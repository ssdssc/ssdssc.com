import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDoc, openDoc } from "../../src/lib/mpsu-engine/db.mjs";
import { parseFollowers } from "../../src/lib/mpsu-engine/followers.mjs";
import { readInstagram } from "../../src/lib/mpsu-engine/instagram.mjs";
import { effectiveMetrics } from "../../src/lib/mpsu-engine/scoring.mjs";

/** A made-up Instagram with one post for the first school. */
function setup({ accounts = [{ id: "17", username: "ss.dssc" }], comments = [{ username: "a" }, { username: "a" }, { username: "ss.dssc" }], total = 3 } = {}) {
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
      "900/insights": { data: [{ name: "shares", values: [{ value: 4 }] }] },
      "900/comments": { data: comments },
      17: { followers_count: total },
    }[path];
    return reply ? { ok: true, json: async () => reply } : { ok: false, status: 400, json: async () => ({ error: { message: `no ${path}` } }) };
  };
  const logins = { get: async () => kept.at(-1) ?? null, put: async (v) => { kept.push(v); } };
  return { db, calls, kept, read: (envToken, names) => readInstagram(db, { envToken, logins, fetchImpl, followers: async () => names }) };
}
const numbers = (db) => { const u = db.listUnions()[0]; return [u.ig_likes, u.ig_commenters, u.ig_shares]; };

for (const [name, token, host] of [["unified", "EAAtest", "graph.facebook.com"], ["Instagram", "IGtest", "graph.instagram.com"]]) {
  test(`${name} login: likes, people who commented and reshares are read`, async () => {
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

const people = [{ username: "Fan" }, { username: "fan" }, { from: { username: "stranger" } }, { username: "ss.dssc" }];
test("with a follower list, only followers' comments count, and a new list recounts them", async () => {
  const { db, calls, read } = setup({ comments: people });
  await read("EAAtest");
  assert.deepEqual(numbers(db), [12, 2, 4]); // everyone
  const reads = () => calls.filter((c) => c.endsWith("/900/comments")).length;

  db.doc.ig.followers = { count: 3, at: 1 };
  await read("EAAtest", ["fan", "x", "y"]);
  assert.equal(db.doc.ig.warning, null);
  assert.deepEqual(numbers(db), [12, 1, 4]); // likes and reshares stay as they are
  assert.equal(effectiveMetrics(db.listUnions()[0], "all").comments, 2);
  assert.equal(reads(), 2);
  await read("EAAtest", ["fan", "x", "y"]);
  assert.equal(reads(), 2); // nothing changed, so nothing is read again

  db.doc.ig.followers = { count: 3, at: 2 };
  await read("EAAtest", ["fan", "stranger", "y"]);
  assert.deepEqual(numbers(db), [12, 2, 4]);
  db.doc.ig.followers = null;
  await read("EAAtest");
  assert.equal(effectiveMetrics(db.listUnions()[0], "all").comments, 3); // Instagram's own total again
});

test("an incomplete list is reported, and a list that cannot be opened changes nothing", async () => {
  const { db, read } = setup({ comments: people, total: 100 });
  await read("EAAtest");
  db.doc.ig.followers = { count: 3, at: 1 };
  await read("EAAtest", null);
  assert.match(db.doc.ig.warning, /3 of 100 followers/);
  assert.match(db.doc.ig.warning, /could not be opened/);
  assert.deepEqual(numbers(db), [12, 2, 4]);
});

test("comments without names are reported, not counted as nobody", async () => {
  const { db, read } = setup({ comments: [{ id: "1" }] });
  await read("EAAtest");
  assert.match(db.doc.ig.warning, /did not say who/);
  assert.equal(numbers(db)[1], null);
});

test("follower files: both formats are read, other files are refused", () => {
  const entry = (value, href) => ({ title: "", string_list_data: [{ value, href }] });
  const json = JSON.stringify([entry("Fan.One"), entry(undefined, "https://www.instagram.com/_u/fan_2"), entry("Fan.One")]);
  assert.deepEqual(parseFollowers("followers_1.json", json), ["fan.one", "fan_2"]);
  assert.deepEqual(parseFollowers("followers_1.html", '<a target="_blank" href="https://www.instagram.com/fan.one">fan.one</a><a href="https://www.instagram.com/_u/fan_2">x</a>'), ["fan.one", "fan_2"]);
  assert.throws(() => parseFollowers("following.json", json), /not a follower file/);
  assert.throws(() => parseFollowers("followers_1.json", '{"relationships_following":[]}'), /not a follower file/);
  assert.throws(() => parseFollowers("followers_1.json", "[]"), /No followers/);
});
