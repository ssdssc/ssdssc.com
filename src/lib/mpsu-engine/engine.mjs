import { randomUUID } from "node:crypto";
import { WA_OFF, mergeWork, openDoc } from "./db.mjs";
import { readInstagram } from "./instagram.mjs";
import { METRICS, effectiveMetrics, points } from "./scoring.mjs";
import { LoggedOut, withWhatsApp } from "./whatsapp.mjs";
import { postUnionPolls } from "./whatsapp-post.mjs";

/**
 * Runs the leaderboard: reads votes, and carries out what an admin chooses.
 * "later" keeps a slow job going after the page already has its answer.
 */
const INSTAGRAM_EVERY = 50_000;
const INSTAGRAM_SLOW = 10 * 60_000; // after an error, or when much of Instagram's allowance is used
const INSTAGRAM_BUSY = 50; // percent of the allowance
const BUSY = "WhatsApp is being read right now. Try again in a minute.";
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Instagram stops answering an app that asks too much, so slow down well before that. */
export function isInstagramDue({ lastTry, lastSync, error, usage }, now = Date.now()) {
  return now - (lastTry ?? lastSync ?? 0) > (error || usage >= INSTAGRAM_BUSY ? INSTAGRAM_SLOW : INSTAGRAM_EVERY);
}

/** True while the always-on server holds the WhatsApp connection. */
export const isServerRunning = (doc) => doc.lock?.owner === "server" && doc.lock.until > Date.now();

export class BadRequest extends Error {}
const need = (ok, message) => { if (!ok) throw new BadRequest(message); };
const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= 1e9;

/** Changes that need no connection. Returns the reply. */
export function changeData(db, method, path, b) {
  if (method === "POST" && path === "unions") {
    need(typeof b.name === "string" && b.name.trim() && b.name.length <= 120, "Type the union's name");
    const union = db.addUnion(b.name);
    need(union, "That union is already in the list");
    db.takeSnapshots();
    return { id: union.id };
  }
  const id = method === "PATCH" && path.match(/^unions\/(\d+)$/)?.[1];
  if (id) {
    const union = db.getUnion(Number(id));
    need(union, "Union not found");
    const others = db.listUnions().filter((u) => u.id !== union.id);
    const out = {};
    if ("name" in b) {
      need(typeof b.name === "string" && b.name.trim() && b.name.length <= 120, "The name cannot be empty");
      out.name = b.name.trim();
    }
    if ("hidden" in b) out.hidden = b.hidden ? 1 : 0;
    if ("wa_poll" in b) {
      const { server_id, option } = b.wa_poll ?? {};
      if (server_id) {
        const found = db.getPoll(server_id)?.options.find((o) => o.name === option);
        need(found, "Poll option not found");
        need(!others.some((u) => u.wa_server_id === server_id && u.wa_option === option), "Another union already uses that poll option");
        Object.assign(out, { wa_server_id: server_id, wa_option: option, wa_votes: found.votes });
      } else Object.assign(out, { wa_server_id: null, wa_option: null, wa_votes: null });
    }
    need(!Object.keys(b).some((k) => k.startsWith("override_")), "Votes, likes, comments and reposts are counted automatically and cannot be typed in");
    if ("ig_media_id" in b) {
      const post = b.ig_media_id ? db.doc.ig.posts.find((p) => p.id === b.ig_media_id) : null;
      need(!b.ig_media_id || post, "Instagram post not found");
      need(!post || !others.some((u) => u.ig_media_id === post.id), "Another union already uses that post");
      db.linkPost(union.id, post, true);
    }
    db.updateUnion(union.id, out);
    db.takeSnapshots();
    return { ok: true };
  }
  if (method === "PATCH" && path === "settings") {
    if ("weights" in b) {
      need(METRICS.every((m) => isCount(b.weights?.[m]) && b.weights[m] <= 1000), "Points must be whole numbers");
      db.setSetting("weights", Object.fromEntries(METRICS.map((m) => [m, b.weights[m]])));
    }
    if ("commentMode" in b) {
      need(["unique", "all"].includes(b.commentMode), "Unknown comment rule");
      db.setSetting("commentMode", b.commentMode);
    }
    if ("scoresVisible" in b) db.setSetting("scoresVisible", !!b.scoresVisible);
    if ("frozen" in b) db.setSetting("frozen", b.frozen ? { at: Date.now(), rows: db.liveRows() } : null);
    db.takeSnapshots();
    return { ok: true };
  }
  return null;
}

/** @param {any} options */
export function createEngine({ store, igToken = null, later, connect = withWhatsApp, instagram = readInstagram, lockWaitMs = 20_000, postTiming, holder = null }) {
  /** Only one WhatsApp connection may exist at a time. Returns false if it stayed busy. */
  let turn = Promise.resolve();
  async function locked(seconds, waitMs, claim, run) {
    if (holder) {
      // The always-on server already holds the lock, so its jobs only take turns with each other.
      const mine = turn.then(async () => {
        if (!(await store.update((db) => claim(db)))) return false;
        await run();
        return true;
      });
      turn = mine.catch(() => {});
      return mine;
    }
    const id = randomUUID();
    const giveUp = Date.now() + waitMs;
    for (;;) {
      const got = await store.update((db) => {
        if (db.doc.lock?.until > Date.now()) return "busy";
        if (!claim(db)) return "no";
        db.doc.lock = { id, until: Date.now() + seconds * 1000 };
        return "yes";
      });
      if (got === "no") return false;
      if (got === "yes") break;
      if (Date.now() > giveUp) return false;
      await sleep(1500);
    }
    try {
      await run();
      return true;
    } finally {
      await store.update((db) => { if (db.doc.lock?.id === id) db.doc.lock = null; });
    }
  }

  /** Runs a slow job on a copy of the data, then brings its results into the current data. */
  async function job(run) {
    const base = await store.load();
    const work = openDoc(structuredClone(base));
    try {
      return await run(work);
    } finally {
      await store.update((db) => { mergeWork(db, base, work.doc); });
    }
  }

  /** One WhatsApp connection. What went wrong, if anything, is shown on the admin page. */
  async function whatsapp(work, run, options = {}) {
    const { wa } = work.doc;
    try {
      const login = options.onQr ? null : await store.getSecret("wa-login");
      if (!login && !options.onQr) throw new LoggedOut("Link the WhatsApp number again");
      const result = await connect({ login, saveLogin: (l) => store.putSecret("wa-login", l), ...options }, async (client) => {
        Object.assign(wa, { state: "on", linked: true, qr: null, number: client.number });
        return run(client);
      });
      wa.error = null;
      return result;
    } catch (e) {
      if (e instanceof LoggedOut) {
        await store.remove("wa-login");
        Object.assign(wa, WA_OFF, { error: e.message });
      } else wa.error = e.message;
      throw e;
    }
  }

  /** Returns the numbers of known polls that are no longer in the channel. */
  async function readVotes(work, client) {
    const channel = work.doc.settings.waChannel;
    if (!channel) return [];
    const { polls, warning, from } = await client.readPolls(channel.jid);
    polls.forEach(work.savePoll);
    work.applyPollVotes();
    Object.assign(work.doc.wa, { warning, lastSync: Date.now() });
    return work.listPolls().map((p) => p.server_id).filter((id) => Number(id) >= from && !polls.some((p) => p.serverId === id));
  }
  /** Reads votes and forgets polls deleted in WhatsApp. "sure" looks twice now instead of waiting for the next read. */
  async function readVotesAndDeletions(work, client, sure) {
    const gone = await readVotes(work, client);
    if (!gone.length) return;
    if (!sure) return work.notePollsMissing(gone);
    await sleep(postTiming?.settleMs ?? 3000);
    const again = await readVotes(work, client);
    work.removePolls(gone.filter((id) => again.includes(id)));
  }
  async function readChannels(work, client) {
    const channels = await client.channels();
    work.doc.wa.channels = channels;
    // Keep the chosen channel's name and rights up to date.
    const chosen = work.doc.settings.waChannel;
    if (chosen) work.setSetting("waChannel", channels.find((c) => c.jid === chosen.jid) ?? { ...chosen, canPost: false });
  }

  async function readAll(force) {
    await job(async (work) => {
      const { doc } = work;
      const igDue = igToken && (force || isInstagramDue(doc.ig));
      await Promise.all([
        doc.wa.linked && doc.settings.waChannel ? whatsapp(work, (client) => readVotesAndDeletions(work, client, force)).catch(() => {}) : null,
        igDue ? instagram(work, { envToken: igToken, logins: { get: () => store.getSecret("ig-login"), put: (v) => store.putSecret("ig-login", v) } }) : null,
      ]);
    });
  }

  /**
   * What the public page shows. When the numbers are getting old, a new read starts by itself:
   * sooner when "watched", because someone has the page open.
   */
  async function publicScores(watched = false) {
    const saved = await store.scores();
    if (!saved) return { notStarted: true };
    const due = (watched ? saved.watchedSync : null) ?? saved.nextSync;
    if (due != null && Date.now() >= due) later(() => refresh(due));
    return saved.scores;
  }
  /** Many visitors may ask at once; only the first one after "due" gets to read. */
  const refresh = (due) => locked(110, 0, (db) => {
    if (db.doc.lastTry >= due || db.doc.settings.frozen) return false;
    db.doc.lastTry = Date.now();
    return true;
  }, () => readAll(false));

  async function adminData() {
    const doc = await store.load();
    const db = openDoc(doc);
    const s = db.settings();
    const jumps = new Set(db.jumps());
    const working = doc.lock?.until > Date.now();
    const wa = { ...doc.wa, live: isServerRunning(doc) };
    return {
      settings: { ...s, frozen: s.frozen ? { at: s.frozen.at } : null },
      unions: db.listUnions().map((u) => {
        const metrics = effectiveMetrics(u, s.commentMode);
        return { ...u, metrics, points: points(metrics, s.weights), jump: jumps.has(u.id) };
      }),
      polls: db.listPolls(),
      posts: doc.ig.posts,
      // A job that was cut off must not leave the page waiting for ever.
      whatsapp: working ? wa : { ...wa, qr: null, posting: null, state: wa.linked ? "on" : "off" },
      instagram: { ...doc.ig, posts: undefined, configured: !!igToken },
    };
  }

  /** For quick actions: connect, do it, answer. */
  async function now(run, seconds = 60) {
    let failed;
    const ok = await locked(seconds + 15, lockWaitMs, () => true, () => job((work) => run(work)).catch((e) => { failed = e; }));
    need(ok, BUSY);
    if (failed) throw new BadRequest(failed.message);
    return { ok: true };
  }
  /** For slow actions: the page gets its answer now and follows the progress. */
  async function start(seconds, claim, run) {
    let answer;
    const started = new Promise((ok) => { answer = ok; });
    later(async () => {
      try {
        const ok = await locked(seconds + 15, lockWaitMs, claim, async () => { answer(null); await run(); });
        if (!ok) answer(new BadRequest(BUSY));
      } catch (e) {
        answer(e);
      }
    });
    const problem = await started;
    if (problem) throw problem;
    return { ok: true };
  }
  const show = (fields) => store.update((db) => { Object.assign(db.doc.wa, fields); });

  async function linkNumber() {
    const claim = (db) => { Object.assign(db.doc.wa, WA_OFF, { state: "connecting" }); return true; };
    return start(200, claim, async () => {
      let result = { ...WA_OFF };
      try {
        await job(async (work) => {
          await whatsapp(work, async (client) => {
            await show({ state: "connecting", qr: null });
            await readChannels(work, client);
            await readVotes(work, client);
          }, { onQr: (qr) => show({ state: "scan", qr }), seconds: 190 }).finally(() => { result = work.doc.wa; });
        });
      } catch { /* the reason is in result.error */ }
      await show({ ...result, qr: null, state: result.linked ? "on" : "off" });
    });
  }

  async function postPolls() {
    const check = (doc) => {
      const channel = doc.settings.waChannel;
      need(doc.wa.linked, "Link the WhatsApp number first");
      need(channel, "Choose a channel first");
      need(channel.canPost, "The linked number is not an admin of this channel, so it cannot post there");
      return channel;
    };
    check(await store.load());
    const claim = (db) => { check(db.doc); Object.assign(db.doc.wa, { posting: { done: 0, total: 0 }, postError: null }); return true; };
    return start(270, claim, async () => {
      let postError = null;
      await job((work) => whatsapp(work, async (client) => {
        await readChannels(work, client); // the number may have been removed as admin
        const { jid } = check(work.doc);
        await postUnionPolls({
          db: work,
          send: (message) => client.send(jid, message),
          sync: async () => {
            const gone = await readVotes(work, client);
            if (work.doc.wa.warning?.startsWith("Vote counts")) throw new Error(work.doc.wa.warning);
            return gone;
          },
          onProgress: (done, total) => show({ posting: { done, total } }),
          gapMs: () => 12_000 + Math.random() * 6000, // slow on purpose, but short enough for one run
          ...postTiming,
        });
      }, { seconds: 255 })).catch((e) => { postError = e.message; });
      await show({ posting: null, postError });
    });
  }

  async function switchChannel(channel) {
    await store.update((db) => {
      if (db.settings().waChannel?.jid !== channel.jid) db.clearPolls(); // message numbers are per channel
      db.setSetting("waChannel", channel);
      db.takeSnapshots();
    });
    return now((work) => whatsapp(work, (client) => readVotes(work, client)));
  }

  async function run(method, path, body) {
    if (method === "POST" && path === "sync") {
      const doc = await store.load();
      need(!doc.settings.frozen, "Results are locked. Unlock them to update again");
      need(igToken || doc.wa.linked, "Link the WhatsApp number first");
      need(igToken || doc.settings.waChannel, "Choose a channel first");
      const ok = await locked(110, lockWaitMs, (db) => { db.doc.lastTry = Date.now(); return true; }, () => readAll(true));
      need(ok, BUSY);
      const { wa, ig } = await store.load();
      need(!wa.error, wa.error);
      need(!igToken || !ig.error, `Instagram could not be read: ${ig.error}`);
      return { ok: true };
    }
    switch (method === "POST" && path) {
      case "whatsapp/connect": {
        const { wa } = await store.load();
        return wa.linked ? now((work) => whatsapp(work, (client) => readChannels(work, client))) : linkNumber();
      }
      case "whatsapp/logout": {
        let told = true;
        const ok = await locked(60, lockWaitMs, () => true, async () => {
          const login = await store.getSecret("wa-login");
          if (login) await connect({ login, saveLogin: async () => {}, seconds: 25 }, (client) => client.logout()).catch((e) => { told = e instanceof LoggedOut; });
          await store.remove("wa-login");
          await show({ ...WA_OFF, error: told ? null : "The login was deleted here, but WhatsApp could not be told. On the phone, open Linked devices and remove this device." });
        });
        need(ok, BUSY);
        return { ok: true };
      }
      case "whatsapp/channels":
        return now((work) => whatsapp(work, (client) => readChannels(work, client)));
      case "whatsapp/select": {
        const channel = (await store.load()).wa.channels.find((c) => c.jid === body.jid);
        need(channel, "Channel not found. Refresh the list and try again");
        return switchChannel(channel);
      }
      case "whatsapp/create": {
        const { name, description, replace } = body;
        need(typeof name === "string" && name.trim() && name.length <= 100, "Type a channel name");
        need(description == null || (typeof description === "string" && description.length <= 2000), "The description is too long");
        need(replace === true || !(await store.load()).settings.waChannel, "A channel is already set");
        let made;
        await now((work) => whatsapp(work, async (client) => { made = await client.createChannel(name.trim(), description?.trim() || undefined); }));
        await store.update((db) => { db.doc.wa.channels.push(made); });
        return switchChannel(made);
      }
      case "whatsapp/union-polls":
        return postPolls();
    }
    const reply = await store.update((db) => changeData(db, method, path, body));
    need(reply, "Unknown action");
    return reply;
  }

  /** For the always-on server: read now, unless there is nothing to read. */
  const read = () => locked(110, lockWaitMs, (db) => {
    if (db.doc.settings.frozen) return false;
    db.doc.lastTry = Date.now();
    return true;
  }, () => readAll(false));

  return { publicScores, adminData, run, refresh, read };
}
