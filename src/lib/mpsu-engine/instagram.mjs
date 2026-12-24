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

/**
 * People who commented, once each, and how many comments they wrote. The account's own
 * replies do not count. With a follower list, only the people on it count.
 */
export function countComments(comments, ownUsername, followers = null) {
  const names = comments.map(authorOf).filter((n) => n && n !== ownUsername?.toLowerCase() && (!followers || followers.has(n)));
  return { people: new Set(names).size, comments: names.length };
}

/**
 * Reads all numbers into db. logins keeps the renewed token: { get(), put(value) }.
 * followers() gives the uploaded usernames; it is only asked when comments are counted.
 */
export async function readInstagram(db, { envToken, logins, followers = async () => null, fetchImpl = fetch }) {
  const status = db.doc.ig;
  const unified = envToken.startsWith("EAA");
  const HOST = unified ? UNIFIED : INSTAGRAM;
  const warnings = [];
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

    const listAt = status.followers?.at ?? null;
    let list; // loaded once, and only when needed
    const loadList = async () => {
      if (list === undefined) list = listAt == null ? null : new Set((await followers()) ?? []);
      if (list && !list.size) throw new Error("the follower list could not be opened, upload it again");
      return list;
    };
    if (listAt != null) {
      try {
        status.followersCount = (await api(account, { fields: "followers_count" })).followers_count ?? null;
        if (status.followers.count < status.followersCount * 0.9) {
          warnings.push(`The follower list has ${status.followers.count} of ${status.followersCount} followers: upload a new, complete one`);
        }
      } catch { /* only used for this hint */ }
    }

    const matched = matchPosts(db.listUnions(), posts);
    for (const { id, post } of matched.changes) db.linkPost(id, post, false);
    warnings.push(...matched.warnings);

    for (const u of db.listUnions()) {
      if (!u.ig_media_id) continue;
      const post = posts.find((p) => p.id === u.ig_media_id);
      if (!post) { warnings.push(`${u.name}: its Instagram post was not found`); continue; }
      const fields = {};
      if (post.like_count != null) fields.ig_likes = post.like_count;
      else warnings.push(`${u.name}: likes are hidden on this post`);

      try {
        const ins = await api(`${u.ig_media_id}/insights`, { metric: "shares" });
        const m = ins.data?.find((d) => d.name === "shares");
        const value = m?.values?.[0]?.value ?? m?.total_value?.value;
        if (value != null) fields.ig_shares = value;
      } catch (e) { warnings.push(`${u.name}: shares not read (${e.message})`); }

      // Reading every comment is the slow part, so only do it when the count or the follower list changed.
      if (post.comments_count != null && (post.comments_count !== u.ig_comments || u.ig_commenters == null || (u.ig_list_at ?? null) !== listAt)) {
        try {
          const allowed = await loadList();
          const { items, complete } = await all(`${u.ig_media_id}/comments`, { fields: "id,username,from", limit: "50" }, 100);
          if (post.comments_count > 0 && !items.length) {
            warnings.push(`${u.name}: Instagram reports ${post.comments_count} comments but did not list them, so people cannot be counted`);
          } else if (items.length && !items.some(authorOf)) {
            warnings.push(`${u.name}: Instagram did not say who wrote the comments, so people cannot be counted`);
          } else {
            if (!complete) warnings.push(`${u.name}: too many comments to read them all`);
            const counted = countComments(items, status.account, allowed);
            fields.ig_commenters = counted.people;
            fields.ig_counted = allowed ? counted.comments : null;
            fields.ig_list_at = listAt;
            fields.ig_comments = post.comments_count;
          }
        } catch (e) { warnings.push(`${u.name}: comments not read (${e.message})`); }
      }
      db.updateUnion(u.id, fields);
    }
    status.lastSync = Date.now();
    status.error = null;
  } catch (e) {
    status.error = e.message;
  }
  status.warning = warnings.length ? warnings.slice(0, 5).join(" · ") : null;
}
