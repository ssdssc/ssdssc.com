import { makeHashtag } from "./hashtags.mjs";
import { DEFAULT_WEIGHTS, METRICS, buildLeaderboard, effectiveMetrics, hasSuddenJump } from "./scoring.mjs";

/** All leaderboard data is one JSON document. This wraps it with the rules for reading and changing it. */

const HOUR = 3600_000;
const DEFAULT_SETTINGS = {
  weights: DEFAULT_WEIGHTS,
  commentMode: "unique",
  scoresVisible: true,
  frozen: null, // { at, rows } once the final result is locked
  waChannel: null, // { jid, name, role, canPost, link }
};
export const WA_OFF = {
  state: "off", linked: false, qr: null, number: null, channels: [], error: null, warning: null,
  postError: null, posting: null, lastSync: null,
};
const IG_OFF = { account: null, lastSync: null, error: null, warning: null, posts: [] };
const UNION = {
  logo_url: null, hidden: 0, hashtag: null, ig_media_id: null, ig_permalink: null, ig_by_hand: 0,
  wa_server_id: null, wa_option: null, wa_votes: null, ig_likes: null, ig_comments: null, ig_commenters: null,
  ig_reposts: null,
};

export const emptyDoc = () => ({ rev: 0, nextId: 1, changedAt: null, lastTry: 0, settings: {}, unions: [], polls: [], recent: [], wa: { ...WA_OFF }, ig: { ...IG_OFF }, lock: null });
const byName = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id - b.id;
const nameKey = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function openDoc(doc) {
  const history = []; // new history points from this change, saved as their own row
  const settings = () => ({ ...structuredClone(DEFAULT_SETTINGS), ...structuredClone(doc.settings) });
  const setSetting = (key, value) => {
    if (!(key in DEFAULT_SETTINGS)) throw new Error(`Unknown setting: ${key}`);
    doc.settings[key] = value;
  };

  const listUnions = () => doc.unions.map((u) => ({ ...u })).sort(byName);
  const getUnion = (id) => { const u = doc.unions.find((x) => x.id === id); return u && { ...u }; };
  /** Adds a union, or returns null if one with the same name already exists. */
  const addUnion = (name, logoUrl = null) => {
    const clean = name.trim().replace(/\s+/g, " ");
    const key = nameKey(clean);
    if (!key) throw new Error("Union name is empty");
    if (doc.unions.some((u) => u.name_key === key)) return null;
    // The hashtag is given once and kept, so renaming never breaks a caption already posted.
    const hashtag = makeHashtag(clean, (tag) => doc.unions.some((u) => u.hashtag.toLowerCase() === tag.toLowerCase()));
    const union = { ...UNION, id: doc.nextId++, name: clean, name_key: key, logo_url: logoUrl, hashtag };
    doc.unions.push(union);
    return { ...union };
  };
  const updateUnion = (id, fields) => {
    for (const k of Object.keys(fields)) if (k !== "name" && !(k in UNION)) throw new Error(`Unknown field: ${k}`);
    const union = doc.unions.find((u) => u.id === id);
    if (union) Object.assign(union, fields);
  };
  /** Links a post, or none. The old post's numbers never carry over to the new one. */
  const linkPost = (id, post, byHand) => updateUnion(id, {
    ig_media_id: post?.id ?? null, ig_permalink: post?.permalink ?? null, ig_by_hand: post && byHand ? 1 : 0,
    ig_likes: null, ig_comments: null, ig_commenters: null, ig_reposts: null,
  });

  const getPoll = (serverId) => structuredClone(doc.polls.find((p) => p.server_id === serverId));
  const listPolls = () => structuredClone(doc.polls).sort((a, b) => (b.posted_at ?? 0) - (a.posted_at ?? 0) || Number(b.server_id) - Number(a.server_id));
  const savePoll = ({ serverId, question, options, postedAt }) => {
    // A null count means WhatsApp sent no number this time: keep the last known one.
    const old = doc.polls.find((p) => p.server_id === serverId);
    const merged = options.map((o) => ({ name: o.name, votes: o.votes ?? old?.options.find((x) => x.name === o.name)?.votes ?? null }));
    if (old) {
      Object.assign(old, { question, options: merged });
      delete old.missing;
    }
    else doc.polls.push({ server_id: serverId, question, options: merged, posted_at: postedAt });
  };
  const clearPolls = () => {
    doc.polls = [];
    for (const u of doc.unions) Object.assign(u, { wa_server_id: null, wa_option: null, wa_votes: null });
  };
  /** Forgets polls that were deleted in WhatsApp, with their votes. */
  const removePolls = (serverIds) => {
    doc.polls = doc.polls.filter((p) => !serverIds.includes(p.server_id));
    for (const u of doc.unions) if (serverIds.includes(u.wa_server_id)) Object.assign(u, { wa_server_id: null, wa_option: null, wa_votes: null });
  };
  /** For ordinary reads: a poll is forgotten when two reads in a row do not find it. */
  const notePollsMissing = (serverIds) => {
    const twice = doc.polls.filter((p) => p.missing && serverIds.includes(p.server_id)).map((p) => p.server_id);
    for (const p of doc.polls) if (serverIds.includes(p.server_id)) p.missing = true;
    removePolls(twice);
  };
  /** Copies fresh vote counts from the polls onto the unions linked to them. */
  const applyPollVotes = () => {
    for (const u of doc.unions) {
      const votes = u.wa_server_id && getPoll(u.wa_server_id)?.options.find((o) => o.name === u.wa_option)?.votes;
      if (votes != null) u.wa_votes = votes;
    }
  };

  /**
   * Notes the current numbers of every union whose numbers changed. The document keeps only
   * what the "sudden jump" check needs: the first point, the last hour, and the one before it.
   */
  const takeSnapshots = (now = Date.now()) => {
    const { commentMode } = settings();
    for (const u of doc.unions) {
      const m = effectiveMetrics(u, commentMode);
      const mine = doc.recent.filter((s) => s.union_id === u.id);
      const prev = mine.at(-1);
      if (prev && METRICS.every((k) => prev[k] === m[k])) continue;
      const point = { union_id: u.id, at: now, ...m };
      history.push(point);
      const old = mine.filter((s) => s.at <= now - HOUR);
      const keep = new Set([old[0] ?? mine[0], old.at(-1), ...mine.filter((s) => s.at > now - HOUR)]);
      doc.recent = [...doc.recent.filter((s) => s.union_id !== u.id || keep.has(s)), point];
      doc.changedAt = now;
    }
  };
  const jumps = () => {
    const { weights } = settings();
    return doc.unions.filter((u) => hasSuddenJump(doc.recent.filter((s) => s.union_id === u.id), weights)).map((u) => u.id);
  };

  const liveRows = () => buildLeaderboard(listUnions(), settings());
  /** What the public may see. */
  const publicLeaderboard = () => {
    const s = settings();
    if (!s.scoresVisible) return { hidden: true, final: false, rows: [] };
    return {
      hidden: false, final: !!s.frozen, updatedAt: s.frozen?.at ?? doc.changedAt, weights: s.weights,
      commentMode: s.commentMode, rows: s.frozen ? s.frozen.rows : liveRows(),
    };
  };

  return {
    doc, history, settings, setSetting, listUnions, getUnion, addUnion, updateUnion, linkPost, getPoll, listPolls,
    savePoll, clearPolls, removePolls, notePollsMissing, applyPollVotes, takeSnapshots, jumps, liveRows, publicLeaderboard,
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * Brings the result of a slow job (work, which started from base) into the current data.
 * Anything an admin changed in the meantime wins over what the job found.
 */
export function mergeWork(db, base, work) {
  const { doc } = db;
  if (!same(doc.settings.waChannel, base.settings.waChannel)) return false; // the job read another channel
  const copyChanged = (now, before, after) => {
    for (const k of Object.keys(after)) if (!same(before[k], after[k]) && same(now[k], before[k])) now[k] = structuredClone(after[k]);
  };
  copyChanged(doc.settings, base.settings, work.settings);
  copyChanged(doc.wa, base.wa, work.wa);
  copyChanged(doc.ig, base.ig, work.ig);
  if (!same(base.polls, work.polls)) doc.polls = structuredClone(work.polls);
  for (const now of doc.unions) {
    const before = base.unions.find((u) => u.id === now.id);
    const after = work.unions.find((u) => u.id === now.id);
    if (!before || !after) continue;
    const moved = (keys) => keys.some((k) => now[k] !== before[k]);
    const poll = moved(["wa_server_id", "wa_option"]);
    const post = moved(["ig_media_id", "ig_by_hand"]);
    for (const k of Object.keys(after)) {
      if ((k.startsWith("wa_") && poll) || (k.startsWith("ig_") && post)) continue;
      if (before[k] !== after[k] && now[k] === before[k]) now[k] = after[k];
    }
  }
  // Also unlinks a school that an admin linked to a poll while the job found it deleted.
  db.removePolls(base.polls.map((p) => p.server_id).filter((id) => !work.polls.some((p) => p.server_id === id)));
  db.applyPollVotes();
  db.takeSnapshots();
  return true;
}
