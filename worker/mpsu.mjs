// Always-on server for the Most Popular Science Union leaderboard. Runs on Render as a
// background worker: npm ci --omit=dev, then node worker/mpsu.mjs
import { createServer } from "../src/lib/mpsu-engine/server.mjs";
import { createStore } from "../src/lib/mpsu-engine/store.mjs";

const { ESPER_SUPABASE_URL: url, ESPER_SUPABASE_SERVICE_ROLE_KEY: key, IG_ACCESS_TOKEN, MPSU_PREFIX: prefix } = process.env;
if (!url || !key) {
  console.error("Set ESPER_SUPABASE_URL and ESPER_SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const igToken = IG_ACCESS_TOKEN?.trim() || null;
const server = createServer({ store: createStore({ url: url.trim(), key: key.trim(), igConfigured: !!igToken, prefix }), igToken });
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, server.stop);
// Render starts it again after an exit with an error.
server.start().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
