import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLeaderboard, effectiveMetrics, hasSuddenJump, points } from "../../src/lib/mpsu-engine/scoring.mjs";

const union = (o) => ({ id: 1, name: "A", hidden: 0, ...o });

test("points follow the agreed rules: vote 1, like 1, comment 2, reshare 1", () => {
  assert.equal(points({ votes: 10, likes: 20, comments: 5, shares: 3 }), 43);
});
test("one comment per person, or all comments, depending on the rule", () => {
  const u = union({ ig_comments: 100, ig_commenters: 7 });
  assert.equal(effectiveMetrics(u, "unique").comments, 7);
  assert.equal(effectiveMetrics(u, "all").comments, 100);
});
test("a typed number wins, including zero", () => {
  assert.equal(effectiveMetrics(union({ ig_likes: 50, override_likes: 0 })).likes, 0);
  assert.equal(effectiveMetrics(union({ ig_likes: 50, override_likes: null })).likes, 50);
  assert.equal(effectiveMetrics(union({ wa_votes: 50, override_votes: 9 })).votes, 50, "votes cannot be replaced");
});
test("ties share a rank and hidden unions are left out", () => {
  const rows = buildLeaderboard([
    union({ id: 1, name: "A", wa_votes: 5 }), union({ id: 2, name: "B", wa_votes: 9 }),
    union({ id: 3, name: "C", wa_votes: 5 }), union({ id: 4, name: "D", wa_votes: 1 }),
    union({ id: 5, name: "E", wa_votes: 99, hidden: 1 }),
  ]);
  assert.deepEqual(rows.map((r) => [r.name, r.rank]), [["B", 1], ["A", 2], ["C", 2], ["D", 4]]);
});
test("a sudden jump is flagged, steady growth is not", () => {
  const H = 3600_000, now = 100 * H;
  const s = (hoursAgo, likes) => ({ at: now - hoursAgo * H, votes: 0, likes, comments: 0, shares: 0 });
  assert.equal(hasSuddenJump([s(10, 0), s(2, 80), s(0.2, 600)], undefined, now), true);
  assert.equal(hasSuddenJump([s(10, 0), s(2, 800), s(0.2, 950)], undefined, now), false);
  assert.equal(hasSuddenJump([s(1.5, 0), s(0.2, 600)], undefined, now), false, "voting just opened");
});
