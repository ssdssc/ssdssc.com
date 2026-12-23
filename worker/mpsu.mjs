// Live server for the Most Popular Science Union leaderboard. Runs on Render, free as a web
// service (it sleeps when nobody visits) or paid as a background worker (never sleeps):
// npm ci --omit=dev, then node worker/mpsu.mjs
import { createServer } from "../src/lib/mpsu-engine/server.mjs";
import { createStore } from "../src/lib/mpsu-engine/store.mjs";
import { openPage, saveAddress } from "../src/lib/mpsu-engine/wake.mjs";

const { ESPER_SUPABASE_URL: url, ESPER_SUPABASE_SERVICE_ROLE_KEY: key, IG_ACCESS_TOKEN, MPSU_PREFIX: prefix, PORT, RENDER_EXTERNAL_URL } = process.env;
if (!url || !key) {
  console.error("Set ESPER_SUPABASE_URL and ESPER_SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const igToken = IG_ACCESS_TOKEN?.trim() || null;
const store = createStore({ url: url.trim(), key: key.trim(), igConfigured: !!igToken, prefix });
const server = createServer({ store, igToken });
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, server.stop);

async function main() {
  if (PORT) await openPage(Number(PORT));
  await saveAddress(store, RENDER_EXTERNAL_URL);
  await server.start();
}
// Render starts it again after an exit with an error.
main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
