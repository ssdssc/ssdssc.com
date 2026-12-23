import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Most Popular Science Union leaderboard. Server-only.
 *
 * The scores and the admin actions live in a program on the society's PC. That program
 * writes its state to `mpsu_state` and picks up actions from `mpsu_commands`.
 */

const COOKIE = "mpsu_admin";
const SESSION_MS = 12 * 60 * 60_000;
const PC_SILENT_MS = 60_000;
const IP_LIMIT = 5; // wrong PINs per address in 15 minutes
const DAY_LIMIT = 60; // wrong PINs from everyone in 24 hours
const COMMAND_WAIT_MS = 25_000;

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

function database(): SupabaseClient {
  // Same fallback as the registration routes.
  const url = process.env.ESPER_SUPABASE_URL || process.env.SUPABASE_URL || "https://fdvjeotonmwizfgakeiq.supabase.co";
  return createClient(url, serviceKey(), { auth: { persistSession: false } });
}

export async function readState(key: "public" | "admin" | "pc"): Promise<{ value: unknown; updatedAt: number } | null> {
  const { data, error } = await database().from("mpsu_state").select("value, updated_at").eq("key", key).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { value: data.value, updatedAt: new Date(data.updated_at).getTime() } : null;
}

interface PinCheck {
  salt: string;
  hash: string;
}

async function pcStatus(): Promise<{ online: boolean; pin: PinCheck | null }> {
  const state = await readState("pc");
  return {
    online: !!state && Date.now() - state.updatedAt < PC_SILENT_MS,
    pin: (state?.value as { pin?: PinCheck } | undefined)?.pin ?? null,
  };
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
  day: "Too many wrong PINs today. Use the admin page on the leaderboard PC.",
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

  const { pin: check } = await pcStatus();
  if (!check) return { status: 503, body: { error: "The leaderboard program has not connected yet. Start it on the PC." } };
  const given = scryptSync(typeof pin === "string" ? pin.slice(0, 64) : "", check.salt, 32).toString("hex");
  if (!sameText(given, check.hash)) return { status: 401, body: { error: "Wrong PIN" } };

  await db.from("mpsu_login_attempts").delete().eq("id", attempt.id);
  return { status: 200, body: { ok: true }, cookie: newCookie() };
}

export async function adminPage(request: Request): Promise<ApiResult> {
  if (!hasSession(request)) return { status: 401, body: { error: "Enter the PIN first" } };
  const [{ online }, state] = await Promise.all([pcStatus(), readState("admin")]);
  if (!state) return { status: 503, body: { error: "The leaderboard program has not connected yet. Start it on the PC." } };
  return { status: 200, body: { online, data: state.value } };
}

/** Hands one admin action to the PC and waits for its answer. */
export async function runCommand(request: Request, input: { method?: unknown; path?: unknown; body?: unknown }): Promise<ApiResult> {
  if (!hasSession(request)) return { status: 401, body: { error: "Enter the PIN first" } };
  const { method, path, body = {} } = input;
  if (typeof method !== "string" || typeof path !== "string" || !ALLOWED.some(([m, p]) => m === method && p.test(path))) {
    return { status: 400, body: { error: "Unknown action" } };
  }
  if (typeof body !== "object" || body === null || JSON.stringify(body).length > 20_000) {
    return { status: 400, body: { error: "That is too much data" } };
  }
  if (!(await pcStatus()).online) {
    return { status: 503, body: { error: "The leaderboard PC is offline, so nothing was changed." } };
  }

  const db = database();
  const { data: command, error } = await db.from("mpsu_commands").insert({ method, path, body }).select("id").single();
  if (error) throw new Error(error.message);

  const giveUp = Date.now() + COMMAND_WAIT_MS;
  while (Date.now() < giveUp) {
    await new Promise((ok) => setTimeout(ok, 500));
    const { data } = await db.from("mpsu_commands").select("status, result").eq("id", command.id).maybeSingle();
    if (data?.status === "done") return data.result as ApiResult;
    if (data?.status === "expired") break;
  }
  // Take it back if the PC never picked it up, so it cannot run later by surprise.
  const { data: taken } = await db.from("mpsu_commands").update({ status: "expired" })
    .eq("id", command.id).eq("status", "new").select("id");
  return taken?.length
    ? { status: 503, body: { error: "The leaderboard PC did not answer, so nothing was changed." } }
    : { status: 504, body: { error: "The PC is still working on it. This page updates when it is done." } };
}
