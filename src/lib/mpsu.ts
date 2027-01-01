import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { BadRequest, createEngine, isServerRunning } from "./mpsu-engine/engine.mjs";
import { NotReady, createStore } from "./mpsu-engine/store.mjs";
import { wakeServer } from "./mpsu-engine/wake.mjs";

/**
 * Most Popular Science Union leaderboard. Server-only.
 *
 * All data is in the Supabase table `mpsu_state`. A server on Render (`worker/mpsu.mjs`)
 * keeps the WhatsApp connection open and reads votes live. Visits wake it. While it is not
 * running, visitors start short WhatsApp connections when the numbers are more than a few
 * minutes old.
 */

const COOKIE = "mpsu_admin";
const SESSION_MS = 12 * 60 * 60_000;
const IP_LIMIT = 5; // wrong PINs per address in 15 minutes
const DAY_LIMIT = 60; // wrong PINs from everyone in 24 hours
// The test website on a computer shares the real data but has no Instagram token. If it read the
// votes too, the real website would think everything was just read and skip Instagram.
const STARTS_READS = process.env.NODE_ENV === "production";
const COMMAND_WAIT_MS = 60_000;

const ALLOWED: [string, RegExp][] = [
  ["POST", /^unions$/],
  ["PATCH", /^unions\/\d+$/],
  ["PATCH", /^settings$/],
  ["POST", /^sync$/],
  ["POST", /^whatsapp\/(connect|logout|channels|select|create|union-polls)$/],
];

export interface ApiResult {
  status: number;
  body: Record<string, unknown>;
}

function serviceKey(): string {
  const key = process.env.ESPER_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("ESPER_SUPABASE_SERVICE_ROLE_KEY is not set");
  return key;
}

// Same fallback as the registration routes.
const databaseUrl = () => process.env.ESPER_SUPABASE_URL || process.env.SUPABASE_URL || "https://fdvjeotonmwizfgakeiq.supabase.co";

function database(): SupabaseClient {
  return createClient(databaseUrl(), serviceKey(), { auth: { persistSession: false } });
}

function openStore() {
  return createStore({ url: databaseUrl(), key: serviceKey(), igConfigured: !!process.env.IG_ACCESS_TOKEN?.trim(), prefix: process.env.MPSU_PREFIX });
}
function engine() {
  return createEngine({
    store: openStore(),
    igToken: process.env.IG_ACCESS_TOKEN?.trim() || null,
    // Starts at once: some actions wait for the job to begin before they answer.
    later: (job: () => Promise<unknown>) => after(job().catch((e) => console.error("[mpsu]", e))),
  });
}

const wake = () => after(wakeServer(openStore()).catch((e) => console.error("[mpsu]", e)));

/** watched: the leaderboard is open on someone's screen, so votes are read more often. */
export function publicScores(watched: boolean): Promise<unknown> {
  if (!STARTS_READS) return openStore().scores().then((saved) => saved?.scores ?? { notStarted: true });
  wake();
  return engine().publicScores(watched);
}

interface PinCheck {
  salt: string;
  hash: string;
}

const hmac = (text: string) => createHmac("sha256", `mpsu-admin-v1:${serviceKey()}`).update(text).digest("base64url");

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function hasSession(request: Request): boolean {
  const cookies = request.headers.get("cookie") ?? "";
  const token = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w.-]+)`))?.[1];
  const [ends, id, signature] = token?.split(".") ?? [];
  if (!ends || !id || !signature) return false;
  return sameText(signature, hmac(`${ends}.${id}`)) && Number(ends) > Date.now();
}

const cookieFlags = `Path=/api/esper/mpsu; HttpOnly; SameSite=Strict${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
export const clearedCookie = `${COOKIE}=; ${cookieFlags}; Max-Age=0`;

function newCookie(): string {
  const body = `${Date.now() + SESSION_MS}.${randomBytes(16).toString("base64url")}`;
  return `${COOKIE}=${body}.${hmac(body)}; ${cookieFlags}; Max-Age=${SESSION_MS / 1000}`;
}

/** Blocks requests that another website makes from an admin's browser. */
export function isSameSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  try {
    return !!origin && new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

const TOO_MANY = {
  ip: "Too many wrong PINs. Wait 15 minutes and try again.",
  day: "Too many wrong PINs today. Try again tomorrow.",
};

export async function login(request: Request, pin: unknown): Promise<ApiResult & { cookie?: string }> {
  const db = database();
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const ip_hash = hmac(`ip:${address}`);

  const blocked = async (allowance: number): Promise<string | null> => {
    const count = async (since: number, ip?: string) => {
      let query = db.from("mpsu_login_attempts").select("id", { count: "exact", head: true })
        .gte("created_at", new Date(Date.now() - since).toISOString());
      if (ip) query = query.eq("ip_hash", ip);
      const { count: n, error } = await query;
      if (error || n === null) throw new Error(error?.message ?? "Could not count login attempts");
      return n;
    };
    const [mine, all] = await Promise.all([count(15 * 60_000, ip_hash), count(24 * 3600_000)]);
    if (mine >= IP_LIMIT + allowance) return TOO_MANY.ip;
    return all >= DAY_LIMIT + allowance ? TOO_MANY.day : null;
  };

  const before = await blocked(0);
  if (before) return { status: 429, body: { error: before } };
  // Recorded before the PIN is checked and counted again, so many tries at once cannot slip through.
  const { data: attempt, error } = await db.from("mpsu_login_attempts").insert({ ip_hash }).select("id").single();
  if (error) throw new Error(error.message);
  const after = await blocked(1);
  if (after) return { status: 429, body: { error: after } };

  const check = (await openStore().get("pin")) as PinCheck | null;
  if (!check) return { status: 503, body: { error: "The admin PIN has not been set up yet" } };
  const given = scryptSync(typeof pin === "string" ? pin.slice(0, 64) : "", check.salt, 32).toString("hex");
  if (!sameText(given, check.hash)) return { status: 401, body: { error: "Wrong PIN" } };

  await db.from("mpsu_login_attempts").delete().eq("id", attempt.id);
  return { status: 200, body: { ok: true }, cookie: newCookie() };
}

async function answer(work: () => Promise<unknown>): Promise<ApiResult> {
  try {
    return { status: 200, body: (await work()) as Record<string, unknown> };
  } catch (e) {
    if (e instanceof BadRequest) return { status: 400, body: { error: e.message } };
    if (e instanceof NotReady) return { status: 503, body: { error: e.message } };
    throw e;
  }
}

export async function adminPage(request: Request): Promise<ApiResult> {
  if (!hasSession(request)) return { status: 401, body: { error: "Enter the PIN first" } };
  return answer(async () => {
    const e = engine();
    await publicScores(true); // only to start a read when it is time for one
    return { data: await e.adminData() };
  });
}

/** The saved numbers over time, for the graphs. "after" asks only for what is new. */
export async function historyPage(request: Request, after: string): Promise<ApiResult> {
  if (!hasSession(request)) return { status: 401, body: { error: "Enter the PIN first" } };
  if (after && !/^history:[\w:.-]{1,80}$/.test(after)) return { status: 400, body: { error: "Unknown time" } };
  return answer(() => openStore().history(after));
}

/** Carries out one admin action. */
export async function runCommand(request: Request, input: { method?: unknown; path?: unknown; body?: unknown }): Promise<ApiResult> {
  if (!hasSession(request)) return { status: 401, body: { error: "Enter the PIN first" } };
  const { method, path, body = {} } = input;
  if (typeof method !== "string" || typeof path !== "string" || !ALLOWED.some(([m, p]) => m === method && p.test(path))) {
    return { status: 400, body: { error: "Unknown action" } };
  }
  if (typeof body !== "object" || body === null || JSON.stringify(body).length > 20_000) {
    return { status: 400, body: { error: "That is too much data" } };
  }
  // Whoever holds the WhatsApp connection has to do what needs WhatsApp.
  const needsWhatsApp = path === "sync" || path.startsWith("whatsapp/");
  if (needsWhatsApp && isServerRunning(await openStore().load())) return askServer(method, path, body);
  return answer(() => engine().run(method, path, body as Record<string, unknown>));
}

async function askServer(method: string, path: string, body: object): Promise<ApiResult> {
  const db = database();
  const { data: command, error } = await db.from("mpsu_commands").insert({ method, path, body }).select("id").single();
  if (error) throw new Error(error.message);
  const giveUp = Date.now() + COMMAND_WAIT_MS;
  while (Date.now() < giveUp) {
    await new Promise((ok) => setTimeout(ok, 700));
    const { data } = await db.from("mpsu_commands").select("status, result").eq("id", command.id).maybeSingle();
    if (data?.status === "done") return data.result as ApiResult;
    if (data?.status === "expired") break;
  }
  // Take it back if the server never picked it up, so it cannot run later by surprise.
  const { data: taken } = await db.from("mpsu_commands").update({ status: "expired" })
    .eq("id", command.id).eq("status", "new").select("id");
  return taken?.length
    ? { status: 503, body: { error: "The server did not answer, so nothing was changed. Try again in a few minutes." } }
    : { status: 504, body: { error: "The server is still working on it. This page updates when it is done." } };
}
