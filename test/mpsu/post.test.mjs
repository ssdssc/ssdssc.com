import assert from "node:assert/strict";
import { test } from "node:test";
import { generateWAMessageContent, proto } from "baileys";
import { emptyDoc, openDoc } from "../../src/lib/mpsu-engine/db.mjs";
import { parsePolls } from "../../src/lib/mpsu-engine/whatsapp-parse.mjs";
import { planPolls, pollMessage, postUnionPolls } from "../../src/lib/mpsu-engine/whatsapp-post.mjs";

/** A pretend channel: remembers posts and returns them on sync. */
function channel(db, posts = [], { lose = false } = {}) {
  return {
    posts,
    send: async (m) => { posts.push(m.poll); },
    sync: async () => { if (!lose) posts.forEach((p, i) => db.savePoll({ serverId: String(i + 100), question: p.name, options: p.values.map((name, j) => ({ name, votes: j })), postedAt: 1 })); return []; },
  };
}
const fast = { gapMs: () => 0, settleMs: 0 };
const names = (n) => Array.from({ length: n }, (_, i) => `School ${String.fromCharCode(65 + (i % 26))}${i}`);
const withUnions = (n) => { const db = openDoc(emptyDoc()); names(n).forEach((x) => db.addUnion(x)); return db; };

test("schools are split evenly, never more than 12 in a poll, none lost", () => {
  for (const [n, sizes] of [[2, [2]], [12, [12]], [13, [7, 6]], [24, [12, 12]], [25, [9, 8, 8]], [30, [10, 10, 10]]]) {
    const plan = planPolls(names(n));
    assert.deepEqual(plan.map((p) => p.options.length), sizes);
    const options = plan.flatMap((p) => p.options);
    assert.deepEqual(options.map((o) => Number(o.split(". ")[0])), names(n).map((_, i) => i + 1), "numbers go on through all polls");
    assert.deepEqual(options.map((o) => o.replace(/^\d+\. /, "")).sort(), names(n).sort());
  }
  assert.throws(() => planPolls(["A"]), /at least two/);
  assert.throws(() => planPolls(["A", "a"]), /same name/);
});
test("every union is linked to its own option, and a second run posts nothing", async () => {
  const db = withUnions(24);
  const c = channel(db);
  assert.equal(await postUnionPolls({ db, ...c, ...fast }), 2);
  assert.ok(c.posts.every((p) => p.selectableCount === 1));
  for (const u of db.listUnions()) {
    const p = c.posts[Number(u.wa_server_id) - 100];
    assert.equal(p.values[u.wa_votes], u.wa_option);
    assert.equal(u.wa_option.replace(/^\d+\. /, ""), u.name);
  }
  assert.equal(await postUnionPolls({ db, ...c, ...fast }), 0);
  assert.equal(c.posts.length, 2);
});
test("a poll that was posted but not seen stops the run, and is linked, not reposted, later", async () => {
  const db = withUnions(24);
  const blind = channel(db, [], { lose: true });
  await assert.rejects(postUnionPolls({ db, ...blind, ...fast }), /posted but cannot be found/);
  assert.equal(blind.posts.length, 1);
  const c = channel(db, blind.posts);
  await postUnionPolls({ db, ...c, ...fast });
  assert.equal(c.posts.length, 2);
});
test("nothing is posted if the school list changed after posting, or the channel cannot be read", async () => {
  const db = withUnions(24);
  const c = channel(db);
  await postUnionPolls({ db, ...c, ...fast });
  db.addUnion("Late School");
  await assert.rejects(postUnionPolls({ db, ...c, ...fast }), /are still in the channel/);
  assert.equal(c.posts.length, 2);
  const db2 = withUnions(3), posts = [];
  await assert.rejects(postUnionPolls({ db: db2, ...fast, send: async (m) => posts.push(m), sync: async () => { throw new Error("offline"); } }), /offline/);
  assert.equal(posts.length, 0);
});
test("older polls without numbers are never posted again beside new ones", async () => {
  const db = withUnions(3);
  const c = channel(db, [{ name: "Most Popular Science Union of the Year. Choose 1 school.", values: names(3) }]);
  await c.sync();
  for (const u of db.listUnions()) db.updateUnion(u.id, { wa_server_id: "100", wa_option: u.name });
  await assert.rejects(postUnionPolls({ db, ...c, ...fast }), /are still in the channel/);
  assert.equal(c.posts.length, 1);
});
test("polls deleted in WhatsApp are forgotten and new ones are posted, but only when the channel is surely without them", async () => {
  const old = { name: "Most Popular Science Union of the Year. Choose 1 school.", values: names(3) };
  const start = async () => {
    const db = withUnions(3);
    await channel(db, [old]).sync();
    for (const u of db.listUnions()) db.updateUnion(u.id, { wa_server_id: "100", wa_option: u.name, wa_votes: 5 });
    const posts = [];
    const read = () => posts.map((p, i) => { const serverId = String(200 + i); db.savePoll({ serverId, question: p.name, options: p.values.map((name) => ({ name, votes: 0 })), postedAt: 2 }); return serverId; });
    const gone = () => { const seen = read(); return db.listPolls().map((p) => p.server_id).filter((id) => !seen.includes(id)); };
    return { db, posts, gone, send: async (m) => { posts.push(m.poll); } };
  };
  const a = await start();
  assert.equal(await postUnionPolls({ ...a, sync: async () => a.gone(), ...fast }), 1);
  assert.deepEqual(a.db.listPolls().map((p) => p.server_id), ["200"]);
  assert.ok(a.db.listUnions().every((u) => u.wa_server_id === "200" && u.wa_votes === 0));

  // Seen on the second look, or never missing: nothing is forgotten or posted.
  for (const replies of [[["100"], []], [[]]]) {
    const b = await start();
    await assert.rejects(postUnionPolls({ ...b, sync: async () => replies.shift(), ...fast }), /are still in the channel/);
    assert.equal(b.posts.length, 0);
    assert.ok(b.db.listUnions().every((u) => u.wa_votes === 5));
  }
});
test("the poll WhatsApp gets is single choice and one our reader understands", async () => {
  const content = await generateWAMessageContent(pollMessage("Q", ["A", "B"]), {});
  assert.equal(content.pollCreationMessageV3.selectableOptionsCount, 1);
  const bytes = proto.Message.encode(proto.Message.fromObject(content)).finish();
  const [p] = parsePolls([{ tag: "message", attrs: { server_id: "1", t: "1" }, content: [{ tag: "plaintext", attrs: {}, content: bytes }] }]);
  assert.deepEqual([p.question, p.options.map((o) => o.name)], ["Q", ["A", "B"]]);
});
