import { createHash } from "node:crypto";
import { matchPosts } from "./hashtags.mjs";

/**
 * Official Instagram API. Reads only your own account's posts. Two kinds of token work:
 * Meta's newer "Unified login" (starts with EAA) and the older "Instagram login".
 */
const UNIFIED = "https://graph.facebook.com";
const INSTAGRAM = "https://graph.instagram.com";
const VERSION = "v27.0";
const REFRESH_AFTER = 7 * 24 * 3600_000; // tokens last 60 days; renew weekly

const authorOf = (c) => (c.from?.username || c.username || "").toLowerCase();

/** People who commented, once each. The account's own replies do not count. */
export function countCommenters(comments, ownUsername) {
  const people = new Set(comments.map(authorOf));
  people.delete("");
  people.delete(ownUsername?.toLowerCase());
  return people.size;
}

/** The highest percent of Instagram's allowance in use, from a reply's headers. */
export function usageOf(headers) {
  let most = 0;
  for (const name of ["x-business-use-case-usage", "x-app-usage"]) {
    try {
      const found = JSON.parse(headers.get(name) ?? "{}");
      for (const use of name === "x-app-usage" ? [found] : Object.values(found).flat()) {
        most = Math.max(most, ...["call_count", "total_time", "total_cputime"].map((k) => Number(use[k]) || 0));
      }
    } catch { /* no usable number in this reply */ }
  }
  return most;
}

/** Reads all numbers into db. logins keeps the renewed token: { get(), put(value) }. */
export async function readInstagram(db, { envToken, logins, fetchImpl = fetch }) {
  const status = db.doc.ig;
  const unified = envToken.startsWith("EAA");
  const HOST = unified ? UNIFIED : INSTAGRAM;
  const warnings = [];
  let usage = 0;
  status.lastTry = Date.now();
  const from = createHash("sha256").update(envToken).digest("hex");
  // A renewed token is ignored once the settings hold a different one.
  const kept = unified ? null : await logins.get();
  let login = kept?.from === from ? kept : null;

  async function call(path, params = {}) {
    const url = path.startsWith("https://") ? new URL(path) : new URL(`${HOST}/${path}`);
    // Paging links come from Instagram's reply; never send the token to another host.
    if (url.origin !== HOST) throw new Error("Unexpected Instagram host");
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("access_token", login?.token ?? envToken);
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
    usage = Math.max(usage, usageOf(res.headers));
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) throw new Error(body.error?.message || `Instagram returned ${res.status}`);
    return body;
  }
  const api = (path, params) => call(`${VERSION}/${path}`, params);
  async function all(path, params, maxPages) {
    const out = [];
    let page = await api(path, params);
    for (let i = 1; ; i++) {
      out.push(...(page.data || []));
      if (!page.paging?.next || i >= maxPages) return { items: out, complete: !page.paging?.next };
      page = await call(page.paging.next);
    }
  }

  try {
    try {
      if (unified) { /* its lifetime is set in Meta, and it cannot be renewed here */ }
      else if (!login) await logins.put((login = { from, token: envToken, at: Date.now() })); // a new token cannot be renewed for 24 hours
      else if (Date.now() - login.at > REFRESH_AFTER) {
        const r = await call("refresh_access_token", { grant_type: "ig_refresh_token" });
        if (r.access_token) await logins.put((login = { from, token: r.access_token, at: Date.now() }));
      }
    } catch (e) { warnings.push(`Could not renew the access token: ${e.message}`); }

    let account = "me";
    if (unified) {
      // With this login "me" is a system user, so the Instagram account has to be looked up.
      const accounts = (await api("me/assigned_instagram_accounts", { fields: "id,username" })).data ?? [];
      if (!accounts.length) throw new Error("This token is not connected to an Instagram account");
      if (accounts.length > 1) warnings.push(`The token covers ${accounts.length} Instagram accounts; only ${accounts[0].username} is read`);
      account = accounts[0].id;
      status.account = accounts[0].username;
    } else status.account = (await api("me", { fields: "user_id,username" })).username;
    const posts = (await all(`${account}/media`, { fields: "id,caption,permalink,timestamp,like_count,comments_count", limit: "50" }, 4)).items;
    status.posts = posts.map((p) => ({ id: p.id, permalink: p.permalink, caption: (p.caption || "(no caption)").slice(0, 80) }));

    const matched = matchPosts(db.listUnions(), posts);
    for (const { id, post } of matched.changes) db.linkPost(id, post, false);
    warnings.push(...matched.warnings);

    const readPost = async (u) => {
      const post = posts.find((p) => p.id === u.ig_media_id);
      if (!post) { warnings.push(`${u.name}: its Instagram post was not found`); return; }
      const fields = {};
      if (post.like_count != null) fields.ig_likes = post.like_count;
      else warnings.push(`${u.name}: likes are hidden on this post`);

      try {
        const ins = await api(`${u.ig_media_id}/insights`, { metric: "reposts" });
        const m = ins.data?.find((d) => d.name === "reposts");
        const value = m?.values?.[0]?.value ?? m?.total_value?.value;
        if (value != null) fields.ig_reposts = value;
        else warnings.push(`${u.name}: Instagram gave no repost number`);
      } catch (e) { warnings.push(`${u.name}: reposts not read (${e.message})`); }

      // Reading every comment is the slow part, so only do it when the count moved.
      if (post.comments_count != null && (post.comments_count !== u.ig_comments || u.ig_commenters == null)) {
        try {
          const { items, complete } = await all(`${u.ig_media_id}/comments`, { fields: "id,username,from", limit: "50" }, 100);
          if (post.comments_count > 0 && !items.length) {
            warnings.push(`${u.name}: Instagram reports ${post.comments_count} comments but did not list them, so people cannot be counted`);
          } else if (items.length && !items.some(authorOf)) {
            warnings.push(`${u.name}: Instagram did not say who wrote the comments, so people cannot be counted`);
          } else {
            if (!complete) warnings.push(`${u.name}: too many comments to read them all`);
            fields.ig_commenters = countCommenters(items, status.account);
            fields.ig_comments = post.comments_count;
          }
        } catch (e) { warnings.push(`${u.name}: comments not read (${e.message})`); }
      }
      db.updateUnion(u.id, fields);
    };
    const linked = db.listUnions().filter((u) => u.ig_media_id);
    for (let i = 0; i < linked.length; i += 5) await Promise.all(linked.slice(i, i + 5).map(readPost));
    status.lastSync = Date.now();
    status.error = null;
  } catch (e) {
    status.error = e.message;
  }
  status.usage = usage;
  status.warning = warnings.length ? warnings.slice(0, 5).join(" · ") : null;
}
