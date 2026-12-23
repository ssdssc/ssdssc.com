import { createHash } from "node:crypto";
import { normalizeMessageContent, proto } from "baileys";

const OLD_TEST_POLL = "Test poll: can the leaderboard read this vote?"; // posted while building this; not for voting

/** Turns WhatsApp's raw channel data into polls with vote counts. */

const children = (node) => (Array.isArray(node?.content) ? node.content : []);
function* walk(node) {
  yield node;
  for (const c of children(node)) yield* walk(c);
}
const find = (node, tag) => [...walk(node)].filter((n) => n.tag === tag);

/** Small values can arrive as a string holding one byte per character. */
const toBytes = (content) => (typeof content === "string" ? Buffer.from(content, "latin1") : Buffer.from(content));

/** WhatsApp names an option in the vote list by the SHA-256 of its text. */
export const optionHash = (name) => createHash("sha256").update(name).digest("hex");

function voteKey(content) {
  if (content == null) return null;
  const buf = toBytes(content);
  if (buf.length === 32) return buf.toString("hex");
  const text = buf.toString("utf8").trim();
  if (/^[0-9a-f]{64}$/i.test(text)) return text.toLowerCase();
  const decoded = Buffer.from(text, "base64");
  return decoded.length === 32 ? decoded.toString("hex") : null;
}

function readVotes(message) {
  const lists = find(message, "votes");
  if (!lists.length) return null; // no vote data at all, which is not the same as zero
  const votes = new Map();
  for (const list of lists) {
    for (const v of find(list, "vote")) {
      const key = voteKey(v.content);
      const count = Number(v.attrs?.count);
      if (!key || !Number.isInteger(count)) return null; // unknown format: never guess
      votes.set(key, count);
    }
  }
  return votes;
}

function readPoll(message) {
  const plain = children(message).find((n) => n.tag === "plaintext");
  if (!plain?.content || Array.isArray(plain.content)) return null;
  let content;
  try {
    content = normalizeMessageContent(proto.Message.decode(toBytes(plain.content)));
  } catch {
    return null;
  }
  if (!content) return null;
  const poll = content.pollCreationMessage || content.pollCreationMessageV2 || content.pollCreationMessageV3
    || content.pollCreationMessageV5 || content.pollCreationMessageV6;
  if (!poll) return null;
  return { question: poll.name || "(no question)", options: (poll.options || []).map((o) => o.optionName || "") };
}

/**
 * nodes: any number of raw replies. Votes may come in a different reply from the
 * poll text, so they are matched by server_id. Later replies win.
 */
export function parsePolls(nodes) {
  const polls = new Map();
  const votes = new Map();
  for (const node of nodes) {
    for (const message of find(node, "message")) {
      const id = message.attrs?.server_id;
      if (!id) continue;
      const poll = readPoll(message);
      if (poll) polls.set(id, { serverId: id, ...poll, postedAt: Number(message.attrs.t) * 1000 || null });
      const v = readVotes(message);
      if (v) votes.set(id, v);
    }
    // The vote-count reply lists every poll. One listed without any vote data has
    // no votes, for example after the last voter took their vote back.
    for (const updates of find(node, "message_updates")) {
      for (const message of find(updates, "message")) {
        if (message.attrs?.server_id && !find(message, "votes").length) votes.set(message.attrs.server_id, new Map());
      }
    }
  }
  return [...polls.values()].filter((p) => p.question !== OLD_TEST_POLL).map((p) => {
    const v = votes.get(p.serverId);
    return { ...p, options: p.options.map((name) => ({ name, votes: v ? v.get(optionHash(name)) ?? 0 : null })) };
  });
}

/** The channels the linked number owns, manages or follows. Ones it can post in come first. */
export function parseChannels(list) {
  return (list || [])
    .filter((c) => c?.id && (c.state?.type ?? "ACTIVE") === "ACTIVE")
    .map((c) => {
      const role = c.viewer_metadata?.role ?? "SUBSCRIBER";
      const invite = c.thread_metadata?.invite;
      return {
        jid: c.id,
        name: c.thread_metadata?.name?.text || "(no name)",
        role,
        canPost: role === "OWNER" || role === "ADMIN",
        link: invite ? `https://whatsapp.com/channel/${invite}` : null,
      };
    })
    .sort((a, b) => b.canPost - a.canPost || a.name.localeCompare(b.name));
}
