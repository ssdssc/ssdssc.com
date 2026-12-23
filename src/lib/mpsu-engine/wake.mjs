import { createServer as createHttp } from "node:http";

/**
 * Render's free plan runs the live server as a web service and puts it to sleep after 15
 * minutes without a request. The server saves its own address in the database, and the
 * website calls that address while someone has the leaderboard open.
 */
const NAME = "server";
const EVERY = 4 * 60_000;
const isRender = (url) => { try { const u = new URL(url); return u.protocol === "https:" && u.hostname.endsWith(".onrender.com"); } catch { return false; } };

/** The page that Render checks and the website calls. It tells nothing about the system. */
export function openPage(port) {
  const http = createHttp((_, res) => res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" }).end("ok"));
  return new Promise((ok, fail) => http.once("error", fail).listen(port, "0.0.0.0", () => ok(http)));
}

export async function saveAddress(store, url) {
  if (isRender(url)) await store.put(NAME, { url });
}

let last = 0;
/** Wakes the server, or keeps it awake. Does nothing when there is none. */
export async function wakeServer(store, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (now - last < EVERY) return false;
  last = now;
  const url = (await store.get(NAME))?.url;
  if (!isRender(url)) return false;
  // Waking takes about a minute; the call only has to arrive.
  await fetchImpl(url, { signal: AbortSignal.timeout(10_000), redirect: "manual" }).catch(() => {});
  return true;
}
