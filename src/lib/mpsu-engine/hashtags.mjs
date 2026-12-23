const PREFIX = "ESPER27";
const COMMON = new Set(["college", "school", "vidyalaya", "balika", "girls", "boys", "the", "of"]);

const words = (name) => name
  .replace(/^\p{L}{1,3}\//u, "") // zone codes such as "Co/"
  .replace(/['’.]/g, "")
  .split(/[^\p{L}\p{M}\p{N}]+/u)
  .filter(Boolean);
const join = (list) => PREFIX + list.map((w) => w[0].toUpperCase() + w.slice(1)).join("");

/** "Kingswood College" -> "ESPER27Kingswood". Falls back to the full name when the short one is taken. */
export function makeHashtag(name, isTaken) {
  const all = words(name);
  const short = all.filter((w) => !COMMON.has(w.toLowerCase()));
  for (const tag of [short.length ? join(short) : null, all.length ? join(all) : null]) if (tag && !isTaken(tag)) return tag;
  for (let i = 2; ; i++) if (!isTaken(join(all) + i)) return join(all) + i;
}

/** Hashtags in a caption, in lower case because Instagram ignores capitals. */
export const hashtagsIn = (caption) => new Set([...(caption || "").matchAll(/#([\p{L}\p{M}\p{N}_]+)/gu)].map((m) => m[1].toLowerCase()));

/**
 * Decides which post belongs to which union by hashtag. Posts picked by hand stay.
 * Anything unclear is left as it is and reported, never guessed.
 */
export function matchPosts(unions, posts) {
  const warnings = [];
  const changes = [];
  const byTag = new Map(unions.map((u) => [u.hashtag.toLowerCase(), u]));
  const byHand = new Map(unions.filter((u) => u.ig_media_id && u.ig_by_hand).map((u) => [u.ig_media_id, u]));
  const found = new Map(unions.map((u) => [u.id, []]));
  const unclear = new Set();
  for (const post of posts) {
    const owners = [...hashtagsIn(post.caption)].map((t) => byTag.get(t)).filter(Boolean);
    if (owners.length > 1) {
      unclear.add(post.id);
      warnings.push(`One post has the hashtags of ${owners.map((u) => u.name).join(" and ")}: keep only one`);
    } else if (owners.length && (byHand.get(post.id) ?? owners[0]) !== owners[0]) {
      warnings.push(`The post with ${owners[0].name}'s hashtag is picked by hand for ${byHand.get(post.id).name}`);
    } else if (owners.length) found.get(owners[0].id).push(post);
  }
  for (const u of unions) {
    if (u.ig_by_hand) continue;
    const matches = found.get(u.id);
    if (matches.length > 1) {
      warnings.push(`${matches.length} posts have ${u.name}'s hashtag: keep it on one, or pick the post by hand`);
      if (!u.ig_media_id || matches.some((p) => p.id === u.ig_media_id)) continue;
    }
    const post = matches.length === 1 ? matches[0] : null;
    if (post?.id === (u.ig_media_id ?? undefined)) continue;
    // A linked post that is merely missing from the list, or unclear, is not a reason to drop it.
    if (!post && (!posts.some((p) => p.id === u.ig_media_id) || unclear.has(u.ig_media_id))) continue;
    changes.push({ id: u.id, post });
  }
  return { changes, warnings };
}
