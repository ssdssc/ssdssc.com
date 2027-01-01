/** Pure scoring rules. No database or network here, so they are easy to test. */

export const DEFAULT_WEIGHTS = { votes: 1, likes: 1, comments: 2, shares: 1 };
export const METRICS = ["votes", "likes", "comments", "shares"];

/**
 * The numbers that count for a union: always the collected ones, never typed in.
 * commentMode "unique": one comment per person per post. "all": every comment.
 */
export function effectiveMetrics(union, commentMode = "unique") {
  const collected = {
    votes: union.wa_votes,
    likes: union.ig_likes,
    comments: commentMode === "all" ? union.ig_comments : union.ig_commenters,
    shares: union.ig_reposts, // Instagram's Repost button. The saved points and history call it "shares".
  };
  return Object.fromEntries(METRICS.map((m) => [m, collected[m] ?? 0]));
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

const WINDOW = HOUR / 2;
/** Gaining this much within half an hour is a fast rise. */
const BURST_MIN = { votes: 60, likes: 25, comments: 15, shares: 15 };
/** Losing this much between two reads means accounts were taken away, not that people changed their minds. */
const DROP_MIN = { votes: 20, likes: 10, comments: 5, shares: 5 };

/**
 * Finds the fast rises of one number in one union's history (sorted oldest first).
 * "left" is how much of the rise is still there after sudden losses later on.
 * A fast rise can be real, so a person has to judge it.
 */
export function findBursts(history, metric) {
  const min = BURST_MIN[metric];
  // From nothing to something on Instagram is the first read of a post, not a rise.
  const gains = history.map((p, i) => (!i || (metric !== "votes" && !history[i - 1][metric]) ? 0 : p[metric] - history[i - 1][metric]));
  const fast = history.map(() => false);
  for (let i = 1; i < history.length; i++) {
    // Reads can be far apart, so a long gap may hold more before it counts as fast.
    if (gains[i] >= min * Math.max(1, (history[i].at - history[i - 1].at) / WINDOW)) fast[i] = true;
    let sum = 0;
    for (let j = i; j > 0 && history[i].at - history[j - 1].at <= WINDOW; j--) {
      sum += gains[j];
      if (sum >= min) fast.fill(true, j, i + 1);
    }
  }
  const bursts = [];
  const inside = new Set();
  for (let i = 1; i < history.length; i++) {
    if (!fast[i]) continue;
    let end = i;
    while (fast[end + 1]) end++;
    let [a, b] = [i, end];
    i = end;
    // Leave the ordinary slow steps at both ends out of it.
    while (a < b && gains[a] < min / 6) a++;
    while (b > a && gains[b] < min / 6) b--;
    const amount = gains.slice(a, b + 1).reduce((x, y) => x + y, 0);
    if (amount <= 0) continue;
    for (let k = a; k <= b; k++) inside.add(k);
    bursts.push({ metric, from: history[a - 1].at, to: history[b].at, before: history[a - 1][metric], after: history[b][metric], amount, left: amount });
  }
  history.forEach((p, i) => {
    if (gains[i] > -DROP_MIN[metric] || inside.has(i)) return;
    // The newest rise loses first.
    let loss = -gains[i];
    for (const b of bursts.filter((x) => x.to < p.at).reverse()) {
      const taken = Math.min(b.left, loss);
      b.left -= taken;
      loss -= taken;
    }
  });
  return bursts;
}
