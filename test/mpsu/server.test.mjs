import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDoc, openDoc } from "../../src/lib/mpsu-engine/db.mjs";
import { createEngine } from "../../src/lib/mpsu-engine/engine.mjs";
import { createServer } from "../../src/lib/mpsu-engine/server.mjs";
import { LoggedOut } from "../../src/lib/mpsu-engine/whatsapp.mjs";

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(check, what) {
  for (let i = 0; i < 300; i++) { if (await check()) return; await sleep(10); }
  assert.fail(`never happened: ${what}`);
}
const mine = { jid: "1@newsletter", name: "Mine", role: "OWNER", canPost: true, link: null };
const times = { lock: 400, renew: 50, commands: 10, read: 60_000, gap: 20, settle: 5, retry: 10, retryMax: 50 };

/** A store in memory, with the same promises as the real one. */
function memoryStore({ linked = true } = {}) {
  const doc = emptyDoc();
  const db = openDoc(doc);
  ["Ananda", "Nalanda"].forEach((n) => db.addUnion(n));
  db.savePoll({ serverId: "100", question: "Q", postedAt: 1, options: [{ name: "Ananda", votes: 0 }, { name: "Nalanda", votes: 0 }] });
  db.updateUnion(1, { wa_server_id: "100", wa_option: "Ananda", wa_votes: 0 });
  db.setSetting("waChannel", mine);
  Object.assign(doc.wa, { linked, state: linked ? "on" : "off", channels: [mine] });
  let saved = JSON.stringify(doc);
  const secrets = new Map(linked ? [["wa-login", { creds: "login" }]] : []);
  const queue = [], done = new Map();
  return {
    queue, done, secrets,
    load: async () => JSON.parse(saved),
    update: async (change) => { const d = JSON.parse(saved); const out = change(openDoc(d)); saved = JSON.stringify(d); return out; },
    getSecret: async (k) => secrets.get(k) ?? null, putSecret: async (k, v) => { secrets.set(k, v); }, remove: async (k) => { secrets.delete(k); },
    commands: { take: async () => queue.splice(0), finish: async (id, result) => { done.set(id, result); }, clean: async () => {} },
  };
}
function fakeWhatsApp() {
  const w = { votes: 0, opens: 0, now: 0, most: 0, fail: null, reads: 0 };
  w.open = async (o) => {
    w.opens++;
    if (w.fail) throw w.fail;
    w.most = Math.max(w.most, ++w.now);
    if (o.onQr) await o.onQr("QR");
    let up = true;
    w.vote = (n) => { w.votes = n; if (up) o.onNews(mine.jid); };
    const down = () => { if (up) { up = false; w.now--; } };
    w.cut = () => { down(); o.onEnd(428); };
    return {
      save: async () => o.saveLogin({ creds: "login" }), close: async () => down(),
      client: {
        number: "94", channels: async () => [mine], watch: async () => 90, logout: async () => {},
        readPolls: async () => { w.reads++; return { polls: [{ serverId: "100", question: "Q", postedAt: 1, options: [{ name: "Ananda", votes: w.votes }, { name: "Nalanda", votes: 0 }] }], warning: null }; },
      },
    };
  };
  return w;
}
function run(t, store, w) {
  const log = [];
  const server = createServer({ store, open: w.open, times, log: (x) => log.push(x) });
  const ended = server.start();
  ended.catch(() => {});
  t.after(async () => { server.stop(); await ended.catch(() => {}); });
  return { server, ended, log };
}
const votes = async (store) => (await store.load()).unions[0].wa_votes;
const lockGone = async (store) => (await store.load()).lock === null;

test("one connection stays open and a vote shows without waiting for the next full read", async (t) => {
  const store = memoryStore(), w = fakeWhatsApp();
  const { server, ended } = run(t, store, w);
  await until(() => w.reads === 1, "first read");
  w.vote(3);
  await until(async () => (await votes(store)) === 3, "vote counted");
  w.vote(2);
  await until(async () => (await votes(store)) === 2, "vote taken back");
  assert.deepEqual([w.opens, w.most], [1, 1]);
  server.stop();
  await ended;
  assert.ok(await lockGone(store));
  assert.equal(w.now, 0);
});

test("while it runs the website opens no connection; after a crash the website takes over", async (t) => {
  const store = memoryStore(), w = fakeWhatsApp();
  const { server, ended } = run(t, store, w);
  await until(() => w.reads === 1, "first read");
  let opened = 0;
  const site = createEngine({ store, later: (j) => j(), lockWaitMs: 0, connect: async () => { opened++; throw new Error("x"); } });
  assert.equal((await site.adminData()).whatsapp.live, true);
  await assert.rejects(site.run("POST", "sync", {}), /being read right now/);
  assert.equal(opened, 0);
  server.stop();
  await ended;
  await store.update((db) => { db.doc.lock = { id: "crashed", owner: "server", until: Date.now() - 1 }; });
  assert.equal((await site.adminData()).whatsapp.live, false);
  await assert.rejects(site.run("POST", "sync", {}), /x/);
  assert.equal(opened, 1);
});

test("a dropped connection comes back by itself, with one connection at a time", async (t) => {
  const store = memoryStore(), w = fakeWhatsApp();
  run(t, store, w);
  await until(() => w.reads === 1, "first read");
  w.votes = 8;
  w.fail = new Error("no internet");
  w.cut();
  await store.update((db) => { db.doc.wa.error = null; });
  await until(() => w.opens >= 3, "tries again");
  assert.equal(await votes(store), 0);
  w.fail = null;
  await until(async () => (await votes(store)) === 8, "votes read after reconnecting");
  assert.equal(w.most, 1);
});

test("admin actions are answered, and logging out ends the connection", async (t) => {
  const store = memoryStore(), w = fakeWhatsApp();
  run(t, store, w);
  await until(() => w.reads === 1, "first read");
  store.queue.push({ id: 1, method: "POST", path: "sync", body: {} }, { id: 2, method: "POST", path: "whatsapp/select", body: { jid: "nope" } });
  await until(() => store.done.size === 2, "answers");
  assert.deepEqual([store.done.get(1).status, store.done.get(2).status], [200, 400]);
  store.queue.push({ id: 3, method: "POST", path: "whatsapp/logout", body: {} });
  await until(() => store.done.has(3), "logout answer");
  const { wa } = await store.load();
  assert.deepEqual([wa.linked, wa.error, w.now, store.secrets.has("wa-login")], [false, null, 0, false]);
});

test("a number can be linked by QR code, and stays connected", async (t) => {
  const store = memoryStore({ linked: false }), w = fakeWhatsApp();
  run(t, store, w);
  store.queue.push({ id: 1, method: "POST", path: "whatsapp/connect", body: {} });
  await until(async () => (await store.load()).wa.linked && w.reads > 0, "linked");
  w.vote(4);
  await until(async () => (await votes(store)) === 4, "live vote");
  assert.deepEqual([w.opens, store.secrets.has("wa-login")], [1, true]);
});

test("an unlinked number is not tried again and again", async (t) => {
  const store = memoryStore(), w = fakeWhatsApp();
  w.fail = new LoggedOut("WhatsApp unlinked this number. Link it again.");
  run(t, store, w);
  await until(async () => !(await store.load()).wa.linked, "marked as unlinked");
  await sleep(200);
  assert.equal(w.opens, 1);
});

test("a second server waits until the first one stops", async (t) => {
  const store = memoryStore(), a = fakeWhatsApp(), b = fakeWhatsApp();
  const first = run(t, store, a);
  await until(() => a.reads === 1, "first server reads");
  run(t, store, b);
  await sleep(600);
  assert.equal(b.opens, 0);
  first.server.stop();
  await first.ended;
  await until(() => b.reads === 1, "second server takes over");
});

test("stopping is quick, even between slow checks", async () => {
  const store = memoryStore(), w = fakeWhatsApp();
  const server = createServer({ store, open: w.open, times: { ...times, lock: 90_000, renew: 30_000 }, log: () => {} });
  const ended = server.start();
  await until(() => w.reads === 1, "first read");
  const at = Date.now();
  server.stop();
  await ended;
  assert.ok(Date.now() - at < 1000 && (await lockGone(store)));
});
