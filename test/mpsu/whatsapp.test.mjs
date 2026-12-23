import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { proto } from "baileys";
import { emptyDoc, openDoc } from "../../src/lib/mpsu-engine/db.mjs";
import { parseChannels, parsePolls } from "../../src/lib/mpsu-engine/whatsapp-parse.mjs";

const sha = (s) => createHash("sha256").update(s).digest();
const pollBytes = (name, options, field = "pollCreationMessageV3") =>
  proto.Message.encode({ [field]: { name, options: options.map((optionName) => ({ optionName })) } }).finish();
const message = (id, ...content) => ({ tag: "message", attrs: { server_id: id, t: "1797000000" }, content });
const plain = (bytes) => ({ tag: "plaintext", attrs: {}, content: bytes });
const votes = (...v) => ({ tag: "votes", attrs: {}, content: v.map(([o, n]) => ({ tag: "vote", attrs: { count: String(n) }, content: sha(o) })) });
const reply = (...m) => ({ tag: "iq", attrs: {}, content: [{ tag: "messages", attrs: {}, content: m }] });

test("reads options and vote counts, and options with no votes are zero", () => {
  const [p] = parsePolls([reply(message("7", plain(pollBytes("Vote for Nalanda", ["Yes 🔬", "Just looking"])), votes(["Yes 🔬", 12])))]);
  assert.equal(p.question, "Vote for Nalanda");
  assert.deepEqual(p.options, [{ name: "Yes 🔬", votes: 12 }, { name: "Just looking", votes: 0 }]);
});
test("votes from a separate, later reply are matched by message number", () => {
  const [p] = parsePolls([reply(message("7", plain(pollBytes("Q", ["Yes", "No"])), votes(["Yes", 1]))), reply(message("7", votes(["Yes", 4], ["No", 2])))]);
  assert.deepEqual(p.options.map((o) => o.votes), [4, 2]);
});
test("missing or unreadable vote data stays unknown instead of zero", () => {
  const poll = plain(pollBytes("Q", ["Yes", "No"]));
  const odd = { tag: "votes", attrs: {}, content: [{ tag: "vote", attrs: { count: "3" }, content: Buffer.from("??") }] };
  for (const m of [message("1", poll), message("1", poll, odd)]) assert.deepEqual(parsePolls([reply(m)])[0].options.map((o) => o.votes), [null, null]);
});
test("ordinary posts are ignored and every poll version is read", () => {
  const text = plain(proto.Message.encode({ conversation: "hello" }).finish());
  assert.equal(parsePolls([reply(message("1", text))]).length, 0);
  for (const f of ["pollCreationMessage", "pollCreationMessageV2", "pollCreationMessageV3", "pollCreationMessageV5"])
    assert.equal(parsePolls([reply(message("2", plain(pollBytes("Q", ["Yes"], f))))]).length, 1, f);
});
test("channel list: rights are read, channels it can post in come first, closed ones are left out", () => {
  const c = (id, name, role, state = "ACTIVE") => ({ id, state: { type: state }, thread_metadata: { name: { text: name }, invite: `code${id}` }, viewer_metadata: { role } });
  const list = parseChannels([c("1", "News", "SUBSCRIBER"), c("2", "Science", "ADMIN"), c("3", "Mine", "OWNER"), c("4", "Gone", "OWNER", "DELETED"), null]);
  assert.deepEqual(list.map((x) => [x.name, x.canPost]), [["Mine", true], ["Science", true], ["News", false]]);
  assert.equal(list[0].link, "https://whatsapp.com/channel/code3");
  assert.deepEqual(parseChannels(null), []);
});
test("taking back a vote lowers the count, down to zero", () => {
  const db = openDoc(emptyDoc());
  const a = db.addUnion("A"), b = db.addUnion("B");
  db.updateUnion(a.id, { wa_server_id: "9", wa_option: "A" });
  db.updateUnion(b.id, { wa_server_id: "9", wa_option: "B" });
  const text = reply(message("9", plain(pollBytes("Q", ["A", "B"]))));
  const read = (...content) => {
    const updates = { tag: "iq", attrs: {}, content: [{ tag: "message_updates", attrs: {}, content: [{ tag: "messages", attrs: {}, content: [message("9", ...content)] }] }] };
    parsePolls([text, updates]).forEach(db.savePoll);
    db.applyPollVotes();
    return db.listUnions().map((u) => u.wa_votes);
  };
  assert.deepEqual(read(votes(["A", 2], ["B", 1])), [2, 1]);
  assert.deepEqual(read(votes(["A", 1])), [1, 0], "B lost its only vote");
  assert.deepEqual(read(), [0, 0], "the poll has no votes left");
  assert.deepEqual(read({ tag: "votes", attrs: {}, content: [{ tag: "vote", attrs: { count: "3" }, content: Buffer.from("??") }] }), [0, 0], "unreadable data changes nothing");
});

test("the old test poll is left out", () => {
  const text = plain(pollBytes("Test poll: can the leaderboard read this vote?", ["Yes, I vote", "Just looking"]));
  assert.deepEqual(parsePolls([reply(message("100", text), message("101", plain(pollBytes("Q", ["A", "B"]))))]).map((p) => p.serverId), ["101"]);
});
