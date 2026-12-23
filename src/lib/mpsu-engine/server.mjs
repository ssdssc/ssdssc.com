import { randomUUID } from "node:crypto";
import { BadRequest, createEngine } from "./engine.mjs";
import { openWhatsApp, timeLimit } from "./whatsapp.mjs";

/**
 * The always-on part: keeps one WhatsApp connection open, reads votes as they come in, and
 * carries out the admin page's WhatsApp actions. It holds the lock the whole time, so the
 * website never opens a second connection. If it stops, the lock runs out and the website
 * goes back to reading by itself.
 */
const TIMES = {
  lock: 150_000, renew: 50_000, commands: 2000,
  read: 5 * 60_000, // a full read even when nothing seems to happen
  gap: 10_000, // at least this long between two reads
  settle: 1500, // many votes at once become one read
  retry: 5000, retryMax: 5 * 60_000,
};

export function createServer({ store, igToken = null, log = console.log, open = openWhatsApp, times = {}, ...engineOptions }) {
  const t = { ...TIMES, ...times };
  const id = randomUUID();
  let session = null;
  let stopped = false;
  let wake;
  const stopping = new Promise((ok) => { wake = ok; });
  const stop = () => { stopped = true; wake(); };
  /** Ends early when the server is stopping, because the host allows little time for that. */
  const sleep = (ms) => {
    let timer;
    return Promise.race([new Promise((ok) => { timer = setTimeout(ok, ms); }), stopping]).then(() => clearTimeout(timer));
  };
  let lost = null;
  let saveTimer = null;
  let news = 0; // when a vote was reported that has not been read yet
  let lastRead = 0;
  let watchUntil = 0;
  let watching = null;
  let failures = 0;
  let retryAt = 0;

  const putLogin = (login) => store.putSecret("wa-login", login);
  async function drop() {
    const s = session;
    session = null;
    watchUntil = 0;
    lastRead = 0;
    clearTimeout(saveTimer);
    saveTimer = null;
    await s?.close();
  }

  /** Same shape as withWhatsApp, but the connection stays open afterwards. */
  async function connect({ login, onQr, seconds = 45 }, run) {
    const limit = timeLimit(seconds);
    if (onQr) await drop();
    if (!session) {
      const mine = await open({
        login, onQr, seconds, saveLogin: putLogin,
        onNews: (jid) => { if (jid === watching) news ||= Date.now(); },
        onLoginChange: () => {
          saveTimer ??= setTimeout(() => { saveTimer = null; session?.save().catch((e) => log(`login not saved: ${e.message}`)); }, 5000);
        },
        onEnd: (code) => {
          if (session !== mine) return;
          log(`WhatsApp disconnected (${code ?? "no reason"})`);
          session = null;
          watchUntil = 0;
          lastRead = 0; // reconnect and read as soon as the short pause is over
          retryAt = Date.now() + t.retry;
        },
      });
      session = mine;
      log("WhatsApp connected");
      await session.save();
    }
    const { client } = session;
    let out = false;
    try {
      return await Promise.race([run({ ...client, logout: async () => { out = true; await client.logout(); } }), limit.late]);
    } catch (e) {
      if (e.message === "WhatsApp took too long to answer") await drop().catch(() => {}); // start fresh next time
      throw e;
    } finally {
      limit.stop();
      if (out) await drop().catch(() => {});
    }
  }

  const engine = createEngine({ store, igToken, connect, holder: id, later: (job) => job().catch((e) => log(`job failed: ${e.message}`)), ...engineOptions });

  /** False while someone else holds the lock. */
  const hold = () => store.update((db) => {
    const { lock } = db.doc;
    if (lock && lock.id !== id && lock.until > Date.now()) return false;
    db.doc.lock = { id, owner: "server", until: Date.now() + t.lock };
    return true;
  });

  async function runCommand(c) {
    let result;
    try {
      result = { status: 200, body: await engine.run(c.method, c.path, c.body) };
    } catch (e) {
      if (!(e instanceof BadRequest)) log(`action ${c.path} failed: ${e.message}`);
      result = e instanceof BadRequest ? { status: 400, body: { error: e.message } } : { status: 500, body: { error: "Something went wrong. Try again." } };
    }
    news ||= Date.now(); // the channel may have changed
    await store.commands.finish(c.id, result);
  }

  /** Reads when it is time to, and keeps the vote reports coming. */
  async function keepReading() {
    const now = Date.now();
    const due = now - lastRead >= t.read || (news && now - news >= t.settle);
    if (!due || now - lastRead < t.gap || now < retryAt) return;
    news = 0;
    lastRead = now;
    await engine.read();
    const doc = await store.load();
    const jid = doc.settings.waChannel?.jid ?? null;
    if (!doc.wa.linked || !jid || doc.settings.frozen) return;
    if (!session) {
      retryAt = Date.now() + Math.min(t.retry * 2 ** failures++, t.retryMax);
      lastRead = 0;
      log(`not connected: ${doc.wa.error}`);
      return;
    }
    failures = 0;
    if (watching !== jid) watchUntil = 0;
    watching = jid;
  }
  async function keepWatching() {
    if (!session || !watching || Date.now() < watchUntil) return;
    watchUntil = Date.now() + 60_000; // try again soon if it fails
    const seconds = await session.client.watch(watching);
    watchUntil = Date.now() + Math.max(seconds * 0.8, 20) * 1000;
  }

  async function every(ms, name, work) {
    let problem = null;
    while (!stopped) {
      try {
        await work();
        problem = null;
      } catch (e) {
        if (problem !== e.message) log(`${name}: ${e.message}`);
        problem = e.message;
      }
      await sleep(ms);
    }
  }

  /** Runs until stop() is called or another server takes over. */
  async function start() {
    let waiting = false;
    while (!stopped && !(await hold())) {
      if (!waiting) log("waiting for the other connection to finish");
      waiting = true;
      await sleep(t.commands);
    }
    if (stopped) return;
    log("started");
    let renewed = Date.now();
    await store.update((db) => { Object.assign(db.doc.wa, { qr: null, posting: null, state: db.doc.wa.linked ? "on" : "off" }); });
    await store.commands.clean();
    await Promise.all([
      every(t.renew, "lock", async () => {
        if (await hold()) renewed = Date.now();
        else lost = "another server took over";
        if (lost) stop();
      }),
      every(Math.min(t.commands, 1000), "lock check", async () => {
        // Without the database we cannot know that we are still the only one.
        if (Date.now() - renewed > t.lock) { lost = "the database has not answered for too long"; stop(); }
      }),
      every(t.commands, "actions", async () => { for (const c of await store.commands.take()) runCommand(c).catch((e) => log(`answer not sent: ${e.message}`)); }),
      every(Math.min(t.commands, 1000), "reading", keepReading),
      every(Math.min(t.commands, 5000), "live votes", keepWatching),
    ]);
    await drop().catch((e) => log(`login not saved: ${e.message}`));
    await store.update((db) => { if (db.doc.lock?.id === id) db.doc.lock = null; }).catch(() => {});
    if (lost) throw new Error(lost);
    log("stopped");
  }

  return { start, stop };
}
