import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDoc, openDoc } from "../../src/lib/mpsu-engine/db.mjs";
import { isInstagramDue } from "../../src/lib/mpsu-engine/engine.mjs";
import { readInstagram } from "../../src/lib/mpsu-engine/instagram.mjs";

/** A made-up Instagram with one post for the first school. */
function setup({ usage = 0, accounts = [{ id: "17", username: "ss.dssc" }], comments = [{ username: "a" }, { username: "a" }, { username: "ss.dssc" }], insights = [{ name: "reposts", values: [{ value: 4 }] }] } = {}) {
  const db = openDoc(emptyDoc());
  db.addUnion("Ananda");
  const { hashtag } = db.listUnions()[0];
  const calls = [], kept = [];
  const fetchImpl = async (url) => {
    calls.push(`${url.host}${url.pathname}`);
    const path = url.pathname.replace(/^\/v[\d.]+\//, "");
    const reply = {
      "me/assigned_instagram_accounts": { data: accounts },
      me: { username: "ss.dssc" },
      [url.host === "graph.facebook.com" ? "17/media" : "me/media"]: { data: [{ id: "900", caption: `Vote! #${hashtag}`, permalink: "https://www.instagram.com/p/x/", timestamp: "2027-01-01T00:00:00+0000", like_count: 12, comments_count: 3 }] },
      "900/insights": { data: insights },
      "900/comments": { data: comments },
    }[path];
    return reply ? { ok: true, headers: new Headers(usage ? { "x-business-use-case-usage": JSON.stringify({ 17: [{ type: "instagram", call_count: usage, total_time: 3 }] }) } : {}), json: async () => reply } : { ok: false, status: 400, headers: new Headers(), json: async () => ({ error: { message: `no ${path}` } }) };
  };
  const logins = { get: async () => kept.at(-1) ?? null, put: async (v) => { kept.push(v); } };
  return { db, calls, kept, read: (envToken) => readInstagram(db, { envToken, logins, fetchImpl }) };
}
const numbers = (db) => { const u = db.listUnions()[0]; return [u.ig_likes, u.ig_commenters, u.ig_reposts]; };

for (const [name, token, host] of [["unified", "EAAtest", "graph.facebook.com"], ["Instagram", "IGtest", "graph.instagram.com"]]) {
  test(`${name} login: likes, people who commented and reposts are read`, async () => {
    const { db, calls, read } = setup();
    await read(token);
    assert.equal(db.doc.ig.error, null);
    assert.equal(db.doc.ig.warning, null);
    assert.equal(db.doc.ig.account, "ss.dssc");
    assert.deepEqual(numbers(db), [12, 1, 4]);
    assert.ok(calls.every((c) => c.startsWith(`${host}/`))); // the token goes nowhere else
  });
}

test("unified login: the token is not copied, and a missing account is explained", async () => {
  const { db, kept, read } = setup({ accounts: [] });
  await read("EAAtest");
  assert.match(db.doc.ig.error, /not connected to an Instagram account/);
  assert.equal(kept.length, 0);
});

test("likes, comments and reposts give points", async () => {
  const { db, read } = setup();
  await read("EAAtest");
  const [row] = db.liveRows();
  assert.equal(row.shares, 4);
  assert.equal(row.points, 12 + 2 + 4); // likes, one person who commented, reposts
});

test("a missing repost number is reported", async () => {
  const { db, read } = setup({ insights: [] });
  await read("EAAtest");
  assert.match(db.doc.ig.warning, /no repost number/);
  assert.equal(db.liveRows()[0].shares, 0);
});

test("comments without names are reported, not counted as nobody", async () => {
  const { db, read } = setup({ comments: [{ id: "1" }] });
  await read("EAAtest");
  assert.match(db.doc.ig.warning, /did not say who/);
  assert.equal(numbers(db)[1], null);
});

test("Instagram is read about every minute, but slows down near its limit or after an error", async () => {
  const MINUTE = 60_000;
  for (const [usage, error, due] of [[3, null, true], [70, null, false], [0, "blocked", false]]) {
    const { db, read } = setup({ usage });
    await read("EAAtest");
    assert.equal(db.doc.ig.usage, usage);
    const ig = { ...db.doc.ig, error };
    assert.equal(isInstagramDue(ig, ig.lastTry + 20_000), false);
    assert.equal(isInstagramDue(ig, ig.lastTry + MINUTE), due);
    assert.equal(isInstagramDue(ig, ig.lastTry + 11 * MINUTE), true);
  }
});
