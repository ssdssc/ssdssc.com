import makeWASocket, { Browsers, BufferJSON, DisconnectReason, S_WHATSAPP_NET, initAuthCreds, isJidNewsletter, proto } from "baileys";
import { executeWMexQuery } from "baileys/lib/Socket/mex.js";
import pino from "pino";
import QRCode from "qrcode";
import { parseChannels, parsePolls } from "./whatsapp-parse.mjs";

/**
 * WhatsApp connections with a linked spare number: short ones for the website, or one that
 * stays open for the always-on server.
 * It never votes, reacts, or writes to people or groups.
 * This is an unofficial connection, so WhatsApp may block the number.
 */
const ALL_CHANNELS_QUERY = "25399611239711790"; // WhatsApp Web's "fetch all newsletters" request
const PAGE = 100;
const MAX_PAGES = 5;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export class LoggedOut extends Error {}

const pack = (v) => JSON.parse(JSON.stringify(v, BufferJSON.replacer));
const unpack = (v) => JSON.parse(JSON.stringify(v), BufferJSON.reviver);

/** The login as plain data: { creds, keys: { "type/id": value } }. */
function openLogin(saved, changed) {
  const creds = saved ? unpack(saved.creds) : initAuthCreds();
  const keys = { ...saved?.keys };
  return {
    creds,
    dump: () => ({ creds: pack(creds), keys: { ...keys } }),
    auth: {
      creds,
      keys: {
        get: async (type, ids) => Object.fromEntries(ids.map((id) => {
          let value = keys[`${type}/${id}`] == null ? null : unpack(keys[`${type}/${id}`]);
          if (type === "app-state-sync-key" && value) value = proto.Message.AppStateSyncKeyData.fromObject(value);
          return [id, value];
        })),
        set: async (data) => {
          for (const type in data) for (const id in data[type]) {
            const value = data[type][id];
            if (value) keys[`${type}/${id}`] = pack(value);
            else delete keys[`${type}/${id}`];
          }
          changed();
        },
      },
    },
  };
}

/**
 * Opens a connection. saveLogin gets the login each time it matters. With onQr, a new number
 * can be linked by scanning the code. onEnd is called once if an open connection drops, and
 * onNews when something happened in a channel.
 */
export async function openWhatsApp({ login: saved, saveLogin, onQr, seconds = 45, makeSocket = makeWASocket, onEnd = () => {}, onNews = () => {}, onLoginChange = () => {} }) {
  const login = openLogin(saved, onLoginChange);
  let sock;
  let loggedOut = false;
  let ready = false;
  const open = () => new Promise((ok, fail) => {
    sock = makeSocket({
      auth: login.auth,
      logger: pino({ level: "silent" }),
      browser: Browsers.windows("Desktop"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      shouldIgnoreJid: (jid) => !isJidNewsletter(jid), // private chats are none of our business
    });
    const s = sock;
    s.ws?.on("CB:notification,type:newsletter", (node) => onNews(node.attrs?.from));
    s.ev.on("creds.update", (change) => { Object.assign(login.creds, change); onLoginChange(); });
    s.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
      if (s !== sock) return;
      if (qr) {
        if (onQr) QRCode.toDataURL(qr, { margin: 2, width: 280 }).then(onQr).catch(fail);
        else fail(new LoggedOut("Link the WhatsApp number first"));
      }
      if (connection === "open") ok();
      if (connection === "close") {
        const code = lastDisconnect?.error?.output?.statusCode;
        if (code === DisconnectReason.loggedOut) fail(new LoggedOut("WhatsApp unlinked this number. Link it again."));
        else if (code === DisconnectReason.forbidden) fail(new Error("WhatsApp refused this number. It may be blocked. Link another number."));
        else fail(Object.assign(new Error(onQr && !login.creds.me ? "The QR code expired. Try again." : `WhatsApp closed the connection (${code ?? "no reason"})`), { code }));
        if (ready) { ready = false; onEnd(code); }
      }
    });
  });
  const save = async () => { if (login.creds.me && !loggedOut) await saveLogin(login.dump()); };
  const close = async () => {
    ready = false;
    const s = sock;
    if (login.creds.me && !loggedOut) await wait(800); // let WhatsApp's last key updates arrive
    try { await save(); } finally { sock = null; s?.end(undefined); }
  };
  const limit = timeLimit(seconds);
  try {
    for (let i = 0; ; i++) {
      try {
        await Promise.race([open(), limit.late]);
        break;
      } catch (e) {
        if (e.code !== DisconnectReason.restartRequired || i > 2) throw e; // normal right after scanning the QR code
        await saveLogin(login.dump());
      }
    }
  } catch (e) {
    await close();
    throw e;
  } finally {
    limit.stop();
  }
  ready = true;
  const client = createClient(sock);
  client.logout = async () => { loggedOut = true; ready = false; await sock.logout(); };
  return { client, save, close };
}

/** "late" fails after the given time. */
export function timeLimit(seconds) {
  let timer;
  const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error("WhatsApp took too long to answer")), seconds * 1000); });
  late.catch(() => {});
  return { late, stop: () => clearTimeout(timer) };
}

/** Connects, runs job(client), and always disconnects. */
export async function withWhatsApp({ seconds = 45, ...options }, job) {
  const limit = timeLimit(seconds);
  const session = await openWhatsApp({ seconds, ...options });
  try {
    return await Promise.race([job(session.client), limit.late]);
  } finally {
    limit.stop();
    await session.close();
  }
}

function collectIds(node, out = []) {
  if (node?.tag === "message" && node.attrs?.server_id) out.push(Number(node.attrs.server_id));
  if (Array.isArray(node?.content)) node.content.forEach((c) => collectIds(c, out));
  return out;
}

function createClient(sock) {
  const ask = (to, content, ms) => sock.query({ tag: "iq", attrs: { id: sock.generateMessageTag(), type: "get", xmlns: "newsletter", to }, content }, ms);
  const messages = (jid, before) => ask(S_WHATSAPP_NET, [{ tag: "messages", attrs: { type: "jid", jid, count: String(PAGE), ...(before && { before: String(before) }) } }]);
  // Vote counts come in this separate reply. WhatsApp ignores the request unless
  // it says which message number to start after.
  const updates = (jid, after) => ask(jid, [{ tag: "message_updates", attrs: { count: String(PAGE), after: String(after) } }], 15_000);

  return {
    number: sock.user?.id?.split(/[:@]/)[0] ?? null,
    /**
     * Every poll in the channel with its votes, and a warning if the votes could not be read.
     * from: the oldest message number that was read. A newer poll that is not listed is gone.
     */
    async readPolls(jid) {
      const replies = [];
      let before = null;
      let from = 0;
      for (let i = 0; i < MAX_PAGES; i++) {
        const reply = await messages(jid, before);
        replies.push(reply);
        const ids = collectIds(reply);
        const lowest = Math.min(...ids);
        from = ids.length < PAGE ? 0 : lowest; // 0: read to the very first message
        if (!from || lowest === before) break;
        before = lowest;
      }
      const ids = replies.flatMap((r) => collectIds(r));
      let warning = null;
      try {
        for (let after = Math.min(...ids) - 1; ids.length && after < Math.max(...ids); after += PAGE) replies.push(await updates(jid, after));
      } catch (e) {
        warning = `Vote counts were not read, so the last known ones are kept (${e.message}).`;
      }
      const polls = parsePolls(replies);
      return { polls, from, warning: warning ?? (polls.length ? null : "No polls found in this channel yet.") };
    },
    async channels() {
      return parseChannels(await executeWMexQuery({ fetch_wamo_sub: false, fetch_status_metadata: false },
        ALL_CHANNELS_QUERY, "xwa2_newsletter_subscribed", sock.query, sock.generateMessageTag));
    },
    async createChannel(name, description) {
      const made = await sock.newsletterCreate(name, description);
      return { jid: made.id, name: made.name || name, role: "OWNER", canPost: true, link: made.invite ? `https://whatsapp.com/channel/${made.invite}` : null };
    },
    send: (jid, message) => sock.sendMessage(jid, message),
    /** Asks WhatsApp to report votes as they happen. Returns for how many seconds it will. */
    watch: async (jid) => Number((await sock.subscribeNewsletterUpdates(jid))?.duration) || 60,
  };
}
