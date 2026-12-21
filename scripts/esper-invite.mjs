#!/usr/bin/env node
/**
 * Creates a one-time special submission link for a closed ESPER registration portal.
 *
 *   npm run esper:invite -- <inter|intra|open> [category] [--hours 72] [--note "Name"] [--base https://ssdssc.com]
 *
 * Examples:
 *   npm run esper:invite -- inter edu-coder --note "Nethmi - Visakha"
 *   npm run esper:invite -- intra --hours 24
 *
 * Signing must match src/lib/esperInvite.ts. Reads the secret from .env (same key the live site uses).
 */
import { createHmac, randomBytes } from "crypto";
import { readFileSync, existsSync } from "fs";
import path from "path";

const CATEGORIES = {
  inter: ["research-team", "graphic-designer", "edu-coder", "article-writer", "popular-union"],
  intra: ["young-inventor", "article-writer"],
  open: ["build-team", "short-film", "photographer"],
};

function loadEnv() {
  const file = path.resolve(process.cwd(), ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function fail(msg) {
  console.error(`\n  ${msg}\n\n  Usage: npm run esper:invite -- <inter|intra|open> [category] [--hours 72] [--note "Name"]\n`);
  process.exit(1);
}

loadEnv();
const args = process.argv.slice(2);
const flags = {};
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) flags[args[i].slice(2)] = args[++i];
  else positional.push(args[i]);
}

const [type, category] = positional;
if (!CATEGORIES[type]) fail(`Unknown portal "${type || ""}". Use inter, intra or open.`);
if (category && !CATEGORIES[type].includes(category)) {
  fail(`Unknown ${type} category "${category}". Use one of: ${CATEGORIES[type].join(", ")}`);
}
const hours = flags.hours ? Number(flags.hours) : 72;
if (!Number.isFinite(hours) || hours <= 0) fail("--hours must be a positive number.");
const base = (flags.base || "https://ssdssc.com").replace(/\/$/, "");

const secretBase =
  process.env.ESPER_INVITE_SECRET ||
  process.env.ESPER_SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!secretBase) fail("No secret found. Add ESPER_SUPABASE_SERVICE_ROLE_KEY to .env.");
const secret = createHmac("sha256", "esper-invite-v1").update(secretBase).digest("hex");

const payload = { t: type, e: Date.now() + hours * 3600 * 1000, n: randomBytes(9).toString("base64url") };
if (category) payload.c = category;
if (flags.note) payload.m = String(flags.note).slice(0, 60);
const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
const sig = createHmac("sha256", secret).update(body).digest("base64url");
const token = `${body}.${sig}`;

const query = new URLSearchParams();
if (category) query.set("category", category);
query.set("invite", token);
const link = `${base}/esper/${type}/register?${query.toString()}`;

console.log(`
  One-time ${type} submission link${category ? ` (${category})` : ""}${flags.note ? ` for ${flags.note}` : ""}
  Expires: ${new Date(payload.e).toLocaleString("en-GB", { timeZone: "Asia/Colombo" })} (Sri Lanka time)

  ${link}
`);
