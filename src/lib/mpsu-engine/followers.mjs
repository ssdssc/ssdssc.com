/** Reads the follower files from Instagram's "Download your information". Runs in the admin's browser. */
const NAME = /^[a-z0-9._]{1,30}$/;
const LINK = /https?:\/\/(?:www\.)?instagram\.com\/(?:_u\/)?([a-z0-9._]{1,30})\/?(?=["'?]|$)/gi;

export const MAX_FOLLOWERS = 100_000;
export const isUsername = (name) => typeof name === "string" && NAME.test(name);

/** Usernames in one file, in lower case. Throws a readable message when it is the wrong file. */
export function parseFollowers(fileName, text) {
  // "following" looks the same inside but is the opposite list, so the name has to match.
  if (!/^followers(_\d+)?( ?\(\d+\))?\.(json|html)$/i.test(fileName)) {
    throw new Error(`${fileName} is not a follower file. Choose followers_1.json, and followers_2.json if there is one`);
  }
  let names;
  if (/\.html$/i.test(fileName)) names = [...text.matchAll(LINK)].map((m) => m[1]);
  else {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error(`${fileName} could not be read`); }
    const list = Array.isArray(data) ? data : data?.relationships_followers;
    if (!Array.isArray(list)) throw new Error(`${fileName} is not a follower file`);
    names = list.map((entry) => {
      const { value, href } = entry?.string_list_data?.[0] ?? {};
      return value || entry?.title || [...(href ?? "").matchAll(LINK)][0]?.[1];
    });
  }
  const clean = [...new Set(names.map((n) => String(n ?? "").trim().toLowerCase()).filter(isUsername))];
  if (!clean.length) throw new Error(`No followers were found in ${fileName}`);
  return clean;
}
