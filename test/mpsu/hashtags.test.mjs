import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDoc, openDoc } from "../../src/lib/mpsu-engine/db.mjs";
import { hashtagsIn, makeHashtag, matchPosts } from "../../src/lib/mpsu-engine/hashtags.mjs";

const union = (id, hashtag, extra = {}) => ({ id, name: `School ${id}`, hashtag, ig_media_id: null, ig_by_hand: 0, ...extra });
const post = (id, caption) => ({ id, caption });
const ids = (r) => r.changes.map((c) => [c.id, c.post?.id ?? null]);

test("hashtags are short, and never the same for two schools", () => {
  const free = () => false;
  assert.equal(makeHashtag("Kingswood College", free), "ESPER27Kingswood");
  assert.equal(makeHashtag("St. Paul's Girls' School - Milagiriya", free), "ESPER27StPaulsMilagiriya");
  assert.equal(makeHashtag("Co/Gothami Balika Vidyalaya", free), "ESPER27Gothami");
  const db = openDoc(emptyDoc());
  const tags = ["Kegalle Girls' College", "Kegalle Boys' College", "Kegalle Boys College!", "Girls College", "Kegalle, Boys College 2"].map((n) => db.addUnion(n)?.hashtag);
  assert.deepEqual(tags.slice(0, 2), ["ESPER27Kegalle", "ESPER27KegalleBoysCollege"]);
  assert.equal(tags[2], undefined, "same school name");
  assert.equal(tags[3], "ESPER27GirlsCollege");
  db.updateUnion(1, { name: "Renamed" });
  assert.equal(db.getUnion(1).hashtag, "ESPER27Kegalle", "renaming keeps it");
});

test("whole hashtags are matched, in any capitals", () => {
  assert.deepEqual([...hashtagsIn("Vote!#ESPER27Royal #esper27royalPanadura, x")], ["esper27royal", "esper27royalpanadura"]);
  const royal = union(1, "ESPER27Royal"), panadura = union(2, "ESPER27RoyalPanadura");
  assert.deepEqual(ids(matchPosts([royal, panadura], [post("p", "Go #esper27ROYALpanadura."), post("q", null)])), [[2, "p"]]);
});

test("unclear posts are reported, not guessed", () => {
  const a = union(1, "A"), b = union(2, "B");
  let r = matchPosts([a, b], [post("p", "#A #B")]);
  assert.deepEqual([ids(r), r.warnings.length], [[], 1], "two schools on one post");
  r = matchPosts([a], [post("p", "#A"), post("q", "#A")]);
  assert.deepEqual([ids(r), r.warnings.length], [[], 1], "two posts for one school");
  r = matchPosts([{ ...a, ig_media_id: "p" }], [post("p", "#A"), post("q", "#A")]);
  assert.deepEqual([ids(r), r.warnings.length], [[], 1], "the linked one stays");
});

test("picked by hand wins; a corrected caption moves the link; a missing post stays linked", () => {
  const hand = union(1, "A", { ig_media_id: "p", ig_by_hand: 1 });
  let r = matchPosts([hand, union(2, "B")], [post("p", "#B"), post("q", "#A")]);
  assert.deepEqual([ids(r), r.warnings.length], [[], 1]);
  const linked = union(1, "A", { ig_media_id: "p" });
  assert.deepEqual(ids(matchPosts([linked, union(2, "B")], [post("p", "#B")])), [[1, null], [2, "p"]]);
  assert.deepEqual(ids(matchPosts([linked], [post("z", "")])), []);
});
