/** Pure scoring rules. No database or network here, so they are easy to test. */

export const DEFAULT_WEIGHTS = { votes: 1, likes: 1, comments: 2, shares: 1 };
export const METRICS = ["votes", "likes", "comments", "shares"];
/** Numbers an admin may type in. WhatsApp votes are always the collected ones. */
export const TYPED = ["likes", "comments", "shares"];

/**
 * The numbers that count for a union. A typed Instagram number always wins over
 * the collected one.
 * commentMode "unique": one comment per person per post. "all": every comment.
 * With a follower list, ig_commenters and ig_counted hold followers' comments only.
 */
export function effectiveMetrics(union, commentMode = "unique") {
  const collected = {
    votes: union.wa_votes,
    likes: union.ig_likes,
    comments: commentMode === "all" ? (union.ig_counted ?? union.ig_comments) : union.ig_commenters,
    shares: union.ig_shares,
  };
  const out = {};
  for (const m of METRICS) out[m] = (TYPED.includes(m) ? union[`override_${m}`] : null) ?? collected[m] ?? 0;
  return out;
}

export function points(metrics, weights = DEFAULT_WEIGHTS) {
  return METRICS.reduce((sum, m) => sum + metrics[m] * weights[m], 0);
}

/** Sorted leaderboard rows. Equal points share a rank: 1, 2, 2, 4. */
export function buildLeaderboard(unions, { weights = DEFAULT_WEIGHTS, commentMode = "unique" } = {}) {
  const rows = unions
    .filter((u) => !u.hidden)
    .map((u) => {
      const metrics = effectiveMetrics(u, commentMode);
      return {
        id: u.id,
        name: u.name,
        logo: u.logo_url || null,
        instagram: u.ig_permalink || null,
        ...metrics,
        points: points(metrics, weights),
      };
    })
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  rows.forEach((row, i) => {
    row.rank = i > 0 && rows[i - 1].points === row.points ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

const HOUR = 3600_000;
export const JUMP_MIN_POINTS = 100;
export const JUMP_FACTOR = 5;

/**
 * True when a union gained far more in the last hour than it normally does.
 * history: snapshots sorted oldest first, saved only when a number changed.
 * It is a hint for a human to look, not proof of cheating.
 */
export function hasSuddenJump(history, weights = DEFAULT_WEIGHTS, now = Date.now()) {
  if (history.length < 2) return false;
  const since = now - HOUR;
  const before = history.filter((s) => s.at <= since);
  if (!before.length) return false;
  const first = before[0];
  const base = before[before.length - 1];
  const hoursBefore = (since - first.at) / HOUR;
  if (hoursBefore < 3) return false; // not enough history to know what is normal
  const gained = points(history[history.length - 1], weights) - points(base, weights);
  const normal = Math.max((points(base, weights) - points(first, weights)) / hoursBefore, 1);
  return gained >= JUMP_MIN_POINTS && gained > normal * JUMP_FACTOR;
}
