import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { openDoc } from "./db.mjs";

/**
 * Keeps everything in the Supabase table mpsu_state, one row per key:
 *   store          all schools, polls, settings and current numbers
 *   scores         what the public page shows, so viewers never load the rest
 *   history:<time> one row for each time numbers changed
 *   wa-login, ig-login  logins, encrypted
 */
const SYNC_EVERY = 110_000; // the database calls every minute, so this makes it every 2 minutes, day and night
const WATCHED_EVERY = 45_000; // while someone has the leaderboard or the admin page open
const TABLE = "mpsu_state";
export class NotReady extends Error {}

export function createStore({ url, key, fetchImpl = fetch, igConfigured = false, prefix = "" }) {
  async function rest(method, path, body, prefer) {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetchImpl(`${url}/rest/v1/${path}`, {
          method, cache: "no-store",
          headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer && { Prefer: prefer }) },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
        });
        const text = await res.text();
        if (!res.ok) throw Object.assign(new Error(`The database returned ${res.status}`), { final: res.status < 500 });
        return text ? JSON.parse(text) : null;
      } catch (e) {
        // Every write here is safe to repeat, so a dropped connection is simply tried again.
        if (e.final || attempt >= 2) throw e;
        await new Promise((ok) => setTimeout(ok, 300 * 2 ** attempt));
      }
    }
  }
  const get = async (name) => (await rest("GET", `${TABLE}?key=eq.${encodeURIComponent(prefix + name)}&select=value`))[0]?.value ?? null;
  const put = (name, value) => rest("POST", `${TABLE}?on_conflict=key`, { key: prefix + name, value }, "resolution=merge-duplicates,return=minimal");
  const remove = (name) => rest("DELETE", `${TABLE}?key=eq.${encodeURIComponent(prefix + name)}`);

  async function load() {
    const doc = await get("store");
    if (!doc) throw new NotReady("The leaderboard has not been set up yet");
    return doc;
  }

  /** When a visit should start the next read. Null means there is nothing to read. */
  const nextSync = (doc, every) => {
    if (doc.settings.frozen || !((doc.wa.linked && doc.settings.waChannel) || igConfigured)) return null;
    return Math.max(doc.lastTry + every, doc.lock?.until ?? 0);
  };

  async function saveScores(db) {
    const { wa } = db.doc;
    // Only WhatsApp is worth the hurry, and not while it is failing.
    const watched = nextSync(db.doc, wa.linked && !wa.error ? WATCHED_EVERY : SYNC_EVERY);
    const value = { rev: db.doc.rev, nextSync: nextSync(db.doc, SYNC_EVERY), watchedSync: watched, scores: db.publicLeaderboard() };
    // Only ever replaced by a newer one, even if two changes finish out of order.
    const done = await rest("PATCH", `${TABLE}?key=eq.${prefix}scores&value->rev=lt.${value.rev}&select=key`, { value }, "return=representation");
    if (!done.length) await rest("POST", `${TABLE}?on_conflict=key`, { key: `${prefix}scores`, value }, "resolution=ignore-duplicates,return=minimal");
  }

  /**
   * Changes the data. "change" may run more than once: if someone else saved first, it runs
   * again on the newest data, so no change is ever lost.
   */
  async function update(change) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const doc = await load();
      const before = JSON.stringify(doc);
      const db = openDoc(doc);
      const result = change(db);
      if (JSON.stringify(doc) === before) return result;
      const rev = doc.rev;
      doc.rev = rev + 1;
      doc.save = randomBytes(6).toString("hex");
      const saved = await rest("PATCH", `${TABLE}?key=eq.${prefix}store&value->>rev=eq.${rev}&select=key`, { value: doc }, "return=representation");
      // A repeated request after a dropped reply finds its own save already there.
      if (saved.length || (await load()).save === doc.save) {
        if (db.history.length) await put(`history:${new Date().toISOString()}:${doc.save}`, db.history);
        await saveScores(db);
        return result;
      }
      await new Promise((ok) => setTimeout(ok, 50 + Math.random() * 200 * (attempt + 1)));
    }
    throw new Error("The leaderboard is busy. Try again.");
  }

  /** Every saved change of the numbers, oldest first. "after" is the "last" of an earlier answer. Rows are named by time (20..). */
  async function history(after = "") {
    const points = [];
    let last = after;
    for (;;) {
      const newer = last ? `&key=gt.${encodeURIComponent(prefix + last)}` : "";
      const rows = await rest("GET", `${TABLE}?select=key,value&key=like.${encodeURIComponent(`${prefix}history:2`)}*${newer}&order=key.asc&limit=1000`);
      for (const r of rows) points.push(...r.value);
      if (rows.length) last = rows.at(-1).key.slice(prefix.length);
      if (rows.length < 1000) return { points: points.sort((a, b) => a.at - b.at), last };
    }
  }

  const cipherKey = createHash("sha256").update(`mpsu-login-v1:${key}`).digest();
  async function putSecret(name, value) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", cipherKey, iv);
    const data = Buffer.concat([c.update(gzipSync(JSON.stringify(value))), c.final()]);
    await put(name, { iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") });
  }
  /** Null when there is none, or when the database key was replaced and it can no longer be opened. */
  async function getSecret(name) {
    const s = await get(name);
    if (!s) return null;
    try {
      const d = createDecipheriv("aes-256-gcm", cipherKey, Buffer.from(s.iv, "base64"));
      d.setAuthTag(Buffer.from(s.tag, "base64"));
      return JSON.parse(gunzipSync(Buffer.concat([d.update(Buffer.from(s.data, "base64")), d.final()])).toString());
    } catch {
      return null;
    }
  }

  /** First-time setup. Never replaces data that is already there. */
  async function create(doc) {
    await rest("POST", `${TABLE}?on_conflict=key`, { key: `${prefix}store`, value: doc }, "resolution=ignore-duplicates,return=minimal");
    const saved = await load();
    await saveScores(openDoc(saved));
    return saved;
  }

  /** Actions the website hands to the always-on server. */
  const commands = {
    take: () => rest("PATCH", "mpsu_commands?status=eq.new", { status: "running" }, "return=representation"),
    finish: (id, result) => rest("PATCH", `mpsu_commands?id=eq.${id}`, { status: "done", result }, "return=minimal"),
    /** After a break, waiting actions are old: drop them instead of surprising someone. */
    async clean() {
      const before = (hours) => new Date(Date.now() - hours * 3600_000).toISOString();
      await rest("PATCH", "mpsu_commands?status=in.(new,running)", { status: "expired" }, "return=minimal");
      await rest("DELETE", `mpsu_commands?created_at=lt.${before(24)}`);
      await rest("DELETE", `mpsu_login_attempts?created_at=lt.${before(48)}`);
    },
  };

  return { commands, load, update, create, history, get, put, remove, putSecret, getSecret, scores: () => get("scores") };
}
