import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDoc, openDoc } from "../../src/lib/mpsu-engine/db.mjs";
import { createEngine } from "../../src/lib/mpsu-engine/engine.mjs";
import { createStore } from "../../src/lib/mpsu-engine/store.mjs";
import { LoggedOut } from "../../src/lib/mpsu-engine/whatsapp.mjs";

/** A pretend Supabase table that understands the few requests the store makes. */
function fakeDatabase() {
  const rows = new Map();
  const fetchImpl = async (input, { method, body, headers }) => {
    await new Promise((ok) => setTimeout(ok, Math.random() * 3));
    const q = new URL(input).searchParams;
    const key = q.get("key")?.slice(3);
    const reply = (data) => new Response(JSON.stringify(data));
    if (method === "GET") return reply(rows.has(key) ? [{ value: JSON.parse(rows.get(key)) }] : []);
    if (method === "DELETE") { rows.delete(key); return new Response(""); }
    const sent = JSON.parse(body);
    if (method === "POST") {
      if (!(headers.Prefer.includes("ignore-duplicates") && rows.has(sent.key))) rows.set(sent.key, JSON.stringify(sent.value));
      return new Response("");
    }
    const now = rows.has(key) ? JSON.parse(rows.get(key)) : null;
    const ok = now && (q.has("value->>rev") ? q.get("value->>rev") === `eq.${now.rev}` : now.rev < Number(q.get("value->rev").slice(3)));
    if (ok) rows.set(key, JSON.stringify(sent.value));
    return reply(ok ? [{ key }] : []);
  };
  return { rows, fetchImpl };
}
const mine = { jid: "1@newsletter", name: "Mine", role: "OWNER", canPost: true, link: null };
const other = { jid: "2@newsletter", name: "Other", role: "SUBSCRIBER", canPost: false, link: null };

/** A pretend WhatsApp with one channel. */
function fakeWhatsApp() {
  const w = { polls: [], open: 0, most: 0, connects: 0, fail: null, during: async () => {}, loggedOut: false };
  w.connect = async ({ login, saveLogin, onQr }, run) => {
    w.connects++;
    w.most = Math.max(w.most, ++w.open);
    try {
      if (w.fail) throw w.fail;
      if (onQr) await onQr("data:image/png;base64,QR");
      else assert.equal(login.creds, "secret-login");
      await w.during();
      const out = await run({
        number: "94700000000",
        readPolls: async () => ({ polls: structuredClone(w.polls), from: w.from ?? 0, warning: w.polls.length ? null : "No polls found in this channel yet." }),
        channels: async () => [mine, other],
        createChannel: async (name) => ({ ...mine, jid: "3@newsletter", name }),
        send: async (jid, { poll }) => { w.polls.push({ serverId: String((w.nextId ?? 100) + w.polls.length), question: poll.name, postedAt: 1, options: poll.values.map((name) => ({ name, votes: 0 })) }); },
        logout: async () => { w.loggedOut = true; },
      });
      await saveLogin({ creds: "secret-login", keys: {} });
      return out;
    } finally { w.open--; }
  };
  return w;
}

async function setup({ schools = ["Ananda", "Nalanda", "Royal"], linked = true } = {}) {
  const base = fakeDatabase();
  const store = createStore({ url: "https://db.test", key: "service-key", fetchImpl: base.fetchImpl });
  const doc = emptyDoc();
  const db = openDoc(doc);
  schools.forEach((n) => db.addUnion(n));
  db.takeSnapshots(1000);
  if (linked) {
    db.setSetting("waChannel", mine);
    Object.assign(doc.wa, { linked: true, state: "on", channels: [mine, other] });
    await store.putSecret("wa-login", { creds: "secret-login", keys: {} });
  }
  await store.create(doc);
  const wa = fakeWhatsApp();
  const jobs = [];
  const engine = createEngine({ store, connect: wa.connect, later: (j) => jobs.push(j()), lockWaitMs: 3000, postTiming: { gapMs: () => 0, settleMs: 0 } });
  const settle = async () => { while (jobs.length) await jobs.shift(); };
  return { ...base, store, wa, engine, settle };
}
const poll = (...options) => ({ serverId: "100", question: "Q", postedAt: 1, options: options.map(([name, votes]) => ({ name, votes })) });
const link = (engine, id, option) => engine.run("PATCH", `unions/${id}`, { wa_poll: { server_id: "100", option } });

test("a visit starts one read when scores are old, and many visitors still cost one connection", async () => {
  const { engine, wa, settle, store } = await setup();
  wa.polls = [poll(["Ananda", 5], ["Nalanda", 2])];
  await Promise.all(Array.from({ length: 8 }, () => engine.publicScores()));
  await settle();
  assert.equal(wa.connects, 1);
  await link(engine, 1, "Ananda");
  const scores = await engine.publicScores();
  await settle();
  assert.equal(wa.connects, 1, "not old yet");
  assert.deepEqual(scores.rows[0], { id: 1, name: "Ananda", logo: null, instagram: null, votes: 5, likes: 0, comments: 0, shares: 0, points: 5, rank: 1 });
  assert.equal((await store.load()).lock, null);
});

test("votes go up and down, and each change is kept as history", async () => {
  const { engine, wa, rows } = await setup();
  wa.polls = [poll(["Ananda", 5])];
  await engine.run("POST", "sync", {});
  await link(engine, 1, "Ananda");
  wa.polls = [poll(["Ananda", 3])];
  await engine.run("POST", "sync", {});
  assert.equal((await engine.publicScores()).rows[0].votes, 3);
  const history = [...rows].filter(([k]) => k.startsWith("history:")).map(([, v]) => JSON.parse(v)[0].votes);
  assert.deepEqual(history.sort(), [3, 5]);
});

test("changes made at the same moment are all saved", async () => {
  const { engine, wa } = await setup();
  wa.polls = [poll(["Ananda", 7], ["Nalanda", 8])];
  await engine.run("POST", "sync", {});
  await Promise.all([
    link(engine, 1, "Ananda"),
    link(engine, 2, "Nalanda"),
    engine.run("PATCH", "settings", { weights: { votes: 2, likes: 1, comments: 2, shares: 1 } }),
    engine.run("POST", "unions", { name: "Zahira" }),
  ]);
  const { rows } = await engine.publicScores();
  assert.deepEqual(rows.map((r) => [r.name, r.points]), [["Nalanda", 16], ["Ananda", 14], ["Royal", 0], ["Zahira", 0]]);
});

test("an admin's change during a read is not overwritten by the read", async () => {
  const { engine, wa } = await setup();
  wa.polls = [poll(["Ananda", 5], ["Nalanda", 2])];
  await engine.run("POST", "sync", {});
  await link(engine, 1, "Ananda");
  wa.polls = [poll(["Ananda", 9], ["Nalanda", 4])];
  wa.during = async () => { wa.during = async () => {}; await link(engine, 1, "Nalanda"); await engine.run("PATCH", "unions/1", { name: "Ananda College" }); };
  await engine.run("POST", "sync", {});
  const u = (await engine.adminData()).unions[0];
  assert.deepEqual([u.name, u.wa_option, u.wa_votes], ["Ananda College", "Nalanda", 4]);
});

test("choosing another channel during a read drops what the read found", async () => {
  const { engine, wa, store } = await setup();
  wa.polls = [poll(["Ananda", 5])];
  wa.during = async () => { wa.during = async () => {}; await store.update((db) => { db.clearPolls(); db.setSetting("waChannel", other); }); };
  await engine.run("POST", "sync", {});
  assert.deepEqual((await engine.adminData()).polls, []);
});

test("two connections never overlap", async () => {
  const { engine, wa } = await setup();
  wa.during = () => new Promise((ok) => setTimeout(ok, 40));
  await Promise.all([engine.run("POST", "sync", {}), engine.run("POST", "whatsapp/channels", {})]);
  assert.deepEqual([wa.connects, wa.most], [2, 1]);
});

test("a failed read keeps the old votes and says why; an unlinked number is forgotten", async () => {
  const { engine, wa, store } = await setup();
  wa.polls = [poll(["Ananda", 5])];
  await engine.run("POST", "sync", {});
  await link(engine, 1, "Ananda");
  wa.fail = new Error("WhatsApp took too long to answer");
  await assert.rejects(engine.run("POST", "sync", {}), /too long/);
  let data = await engine.adminData();
  assert.deepEqual([data.unions[0].wa_votes, data.whatsapp.linked], [5, true]);
  wa.fail = new LoggedOut("WhatsApp unlinked this number. Link it again.");
  await assert.rejects(engine.run("POST", "sync", {}), /unlinked/);
  data = await engine.adminData();
  assert.deepEqual([data.unions[0].wa_votes, data.whatsapp.linked, data.whatsapp.state], [5, false, "off"]);
  assert.equal(await store.getSecret("wa-login"), null);
});

test("linking shows a QR code, then reads the channels; the login is stored encrypted", async () => {
  const { engine, wa, settle, rows } = await setup({ linked: false });
  await assert.rejects(engine.run("POST", "sync", {}), /Link the WhatsApp number first/);
  let seen;
  wa.during = async () => { seen = (await engine.adminData()).whatsapp; };
  await engine.run("POST", "whatsapp/connect", {});
  await settle();
  assert.deepEqual([seen.state, seen.qr], ["scan", "data:image/png;base64,QR"]);
  const { whatsapp } = await engine.adminData();
  assert.deepEqual([whatsapp.state, whatsapp.qr, whatsapp.channels.length], ["on", null, 2]);
  assert.ok(rows.has("wa-login") && !rows.get("wa-login").includes("secret-login"));
  assert.ok(![...rows.values()].some((v) => v.includes("QR")), "no QR code is left behind");
  await engine.run("POST", "whatsapp/select", { jid: mine.jid });
  assert.equal((await engine.adminData()).settings.waChannel.name, "Mine");
});

test("a code nobody scans ends with a clear message", async () => {
  const { engine, wa, settle } = await setup({ linked: false });
  wa.fail = new Error("The QR code expired. Try again.");
  await engine.run("POST", "whatsapp/connect", {});
  await settle();
  const { whatsapp } = await engine.adminData();
  assert.deepEqual([whatsapp.state, whatsapp.linked, whatsapp.error], ["off", false, "The QR code expired. Try again."]);
});

test("posting makes the polls once, links every school, and needs an admin", async () => {
  const schools = Array.from({ length: 24 }, (_, i) => `School ${i}`);
  const { engine, wa, settle, store } = await setup({ schools });
  await engine.run("POST", "whatsapp/union-polls", {});
  await settle();
  let data = await engine.adminData();
  assert.deepEqual([wa.polls.length, data.whatsapp.posting, data.whatsapp.postError], [2, null, null]);
  assert.ok(data.unions.every((u) => u.wa_option.replace(/^\d+\. /, "") === u.name && u.wa_votes === 0));
  await engine.run("POST", "whatsapp/union-polls", {});
  await settle();
  assert.equal(wa.polls.length, 2, "a second press posts nothing");
  const oldIds = wa.polls.map((p) => p.serverId);
  wa.polls = [];
  wa.nextId = 300;
  await engine.run("POST", "whatsapp/union-polls", {});
  await settle();
  data = await engine.adminData();
  assert.deepEqual([wa.polls.length, data.polls.length, data.whatsapp.postError], [2, 2, null], "deleted polls are posted again");
  assert.ok(data.unions.every((u) => u.wa_server_id && !oldIds.includes(u.wa_server_id)));
  await store.update((db) => { db.setSetting("waChannel", other); });
  await assert.rejects(engine.run("POST", "whatsapp/union-polls", {}), /not an admin/);
});

test("a poll deleted in WhatsApp is unlinked: at once by the button, else after two reads in a row miss it", async () => {
  const { engine, wa, store } = await setup();
  const p = poll(["Ananda", 5]);
  const state = async () => { const d = await engine.adminData(); return [d.unions[0].wa_server_id, d.unions[0].wa_votes, d.polls.length]; };
  const fresh = async () => { wa.polls = [p]; await engine.run("POST", "sync", {}); await link(engine, 1, "Ananda"); };
  const read = async () => { await store.update((db) => { db.doc.lastTry = 0; }); await engine.refresh(1); };
  const linked = ["100", 5, 1], gone = [null, null, 0];
  await fresh();
  wa.polls = [];
  await read();
  assert.deepEqual(await state(), linked, "missed once");
  wa.polls = [p];
  await read();
  wa.polls = [];
  await read();
  assert.deepEqual(await state(), linked, "it was back in between");
  wa.fail = new Error("offline");
  await read();
  assert.deepEqual(await state(), linked, "a failed read says nothing");
  wa.fail = null;
  await read();
  assert.deepEqual(await state(), gone);

  await fresh();
  wa.polls = []; wa.from = 200;
  await engine.run("POST", "sync", {});
  assert.deepEqual(await state(), linked, "older than what was read");
  wa.from = 0;
  await engine.run("POST", "sync", {});
  assert.deepEqual(await state(), gone);
});

test("votes are read sooner while someone is watching, but not while WhatsApp is failing", async () => {
  const { engine, wa, settle, store } = await setup();
  const visit = async (watched, age) => {
    await store.update((db) => { db.doc.lastTry = Date.now() - age; });
    const before = wa.connects;
    await engine.publicScores(watched);
    await settle();
    return wa.connects - before;
  };
  assert.deepEqual([await visit(true, 30_000), await visit(false, 60_000), await visit(true, 60_000), await visit(false, 301_000)], [0, 0, 1, 1]);
  wa.fail = new Error("offline");
  assert.equal(await visit(true, 60_000), 1);
  assert.deepEqual([await visit(true, 60_000), await visit(true, 301_000)], [0, 1]);
});

test("logging out deletes the login and keeps the votes", async () => {
  const { engine, wa, rows } = await setup();
  wa.polls = [poll(["Ananda", 5])];
  await engine.run("POST", "sync", {});
  await link(engine, 1, "Ananda");
  await engine.run("POST", "whatsapp/logout", {});
  assert.ok(wa.loggedOut && !rows.has("wa-login"));
  const data = await engine.adminData();
  assert.deepEqual([data.whatsapp.linked, data.whatsapp.error, data.unions[0].wa_votes], [false, null, 5]);
});

test("locked results stop reads, hidden scores show nothing, and typed votes are refused", async () => {
  const { engine, wa, settle } = await setup();
  await engine.run("PATCH", "settings", { frozen: true });
  assert.equal((await engine.publicScores()).final, true);
  await settle();
  assert.equal(wa.connects, 0);
  await assert.rejects(engine.run("POST", "sync", {}), /locked/);
  await engine.run("PATCH", "settings", { scoresVisible: false });
  assert.deepEqual(await engine.publicScores(), { hidden: true, final: false, rows: [] });
  for (const m of ["votes", "likes", "comments", "shares"]) await assert.rejects(engine.run("PATCH", "unions/1", { [`override_${m}`]: 9 }), /automatically/);
});

test("a login saved with a replaced database key counts as not linked", async () => {
  const { store, fetchImpl } = await setup();
  assert.deepEqual(await store.getSecret("wa-login"), { creds: "secret-login", keys: {} });
  assert.equal(await createStore({ url: "https://db.test", key: "new-key", fetchImpl }).getSecret("wa-login"), null);
});

test("an update says so when Instagram could not be read", async () => {
  const { store } = await setup({ linked: false });
  const instagram = async (work) => { work.doc.ig.error = "token refused"; };
  const engine = createEngine({ store, igToken: "EAAtest", instagram, later: () => {} });
  await assert.rejects(engine.run("POST", "sync", {}), /Instagram could not be read: token refused/);
});
