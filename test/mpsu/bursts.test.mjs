import assert from "node:assert/strict";
import { test } from "node:test";
import { findBursts } from "../../src/lib/mpsu-engine/scoring.mjs";

const MIN = 60_000;
/** One school's history from [minute, votes] pairs. */
const votes = (...pairs) => pairs.map(([m, v]) => ({ union_id: 1, at: 1e12 + m * MIN, votes: v, likes: 0, comments: 0, shares: 0 }));
const short = (b) => [b.before, b.after, b.amount, b.left];

test("slow votes are not a fast rise, hundreds in minutes are", () => {
  assert.deepEqual(findBursts(votes([0, 0], [30, 20], [60, 45], [90, 60], [120, 80]), "votes"), []);
  const found = findBursts(votes([0, 40], [60, 43], [70, 142], [71, 443], [72, 739], [200, 741]), "votes");
  assert.deepEqual(found.map(short), [[43, 739, 696, 696]]);
  assert.equal(found[0].from, 1e12 + 60 * MIN);
});
test("a long gap between reads needs more votes before it is fast", () => {
  assert.equal(findBursts(votes([0, 10], [600, 90]), "votes").length, 0);
  assert.deepEqual(findBursts(votes([0, 377], [48, 2021]), "votes").map(short), [[377, 2021, 1644, 1644]]);
});
test("votes taken away later are noted on the rise", () => {
  const found = findBursts(votes([0, 76], [18, 2255], [60, 2221], [61, 1949], [70, 1475], [80, 1436], [90, 1437]), "votes");
  assert.deepEqual(found.map(short), [[76, 2255, 2179, 1360]]);
});
test("the first read of an Instagram post is not a rise", () => {
  const h = votes([0, 0], [10, 0], [20, 0]).map((p, i) => ({ ...p, likes: [0, 80, 82][i] }));
  assert.deepEqual(findBursts(h, "likes"), []);
});
