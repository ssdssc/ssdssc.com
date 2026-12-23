// First-time setup of the leaderboard in Supabase, and changing the admin PIN.
//   node --env-file=.env scripts/mpsu-setup.mjs "<leaderboard folder>"
// Copies schools, polls, settings and history from the old PC program, and the PIN from its
// .env (ADMIN_PIN). Data already in Supabase is never replaced; only the PIN is.
import { randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseEnv } from "node:util";
import { emptyDoc, openDoc } from "../src/lib/mpsu-engine/db.mjs";
import { createStore } from "../src/lib/mpsu-engine/store.mjs";

const folder = process.argv[2];
if (!folder) throw new Error("Give the leaderboard folder");
const store = createStore({ url: process.env.ESPER_SUPABASE_URL, key: process.env.ESPER_SUPABASE_SERVICE_ROLE_KEY, prefix: process.env.MPSU_PREFIX ?? "" });

const pin = parseEnv(readFileSync(join(folder, ".env"), "utf8")).ADMIN_PIN?.trim();
if (!/^\d{6}$/.test(pin ?? "")) throw new Error("ADMIN_PIN in the leaderboard .env must be 6 digits");
const salt = randomBytes(16).toString("hex");
await store.put("pin", { salt, hash: scryptSync(pin, salt, 32).toString("hex") });

const old = new DatabaseSync(join(folder, "data", "leaderboard.db"), { readOnly: true });
const rows = (sql) => old.prepare(sql).all().map((r) => ({ ...r }));
const doc = emptyDoc();
for (const { key, value } of rows("SELECT * FROM settings")) doc.settings[key] = JSON.parse(value);
doc.unions = rows("SELECT * FROM unions ORDER BY id").map(({ override_votes, ...u }) => {
  if (override_votes != null) console.warn(`${u.name}: a typed vote number was left out`);
  return u;
});
doc.nextId = Math.max(0, ...doc.unions.map((u) => u.id)) + 1;
doc.polls = rows("SELECT server_id, question, options, posted_at FROM wa_polls").map((p) => ({ ...p, options: JSON.parse(p.options) }));
const points = rows("SELECT union_id, at, votes, likes, comments, shares FROM snapshots ORDER BY at, id");
doc.changedAt = points.at(-1)?.at ?? null;
for (const u of doc.unions) {
  const mine = points.filter((p) => p.union_id === u.id);
  doc.recent.push(...new Set([mine[0], mine.at(-1)].filter(Boolean)));
}

const already = await store.get("store");
if (!already) {
  await store.put("history:before-move", points);
  await store.create(doc);
}
const saved = openDoc(await store.load());
console.log(already ? "Data was already there and was kept." : "Data copied.", "Schools:", saved.listUnions().length, "Polls:", saved.listPolls().length,
  "Votes:", saved.listUnions().reduce((n, u) => n + (u.wa_votes ?? 0), 0), "PIN saved.");
