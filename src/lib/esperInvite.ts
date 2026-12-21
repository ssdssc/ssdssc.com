import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * One-time "late submission" links for ESPER registration portals that are closed.
 *
 * A token is a signed, expiring permission for one registration type (inter / intra / open),
 * optionally locked to one award category. It is single-use: once a registration carrying
 * the token is saved, the token is rejected. Server-only (uses the service role key).
 */

export interface InvitePayload {
  /** registration type: inter | intra | open */
  t: string;
  /** optional award category slug the link is locked to */
  c?: string;
  /** expiry, ms since epoch */
  e: number;
  /** random id so every link is unique */
  n: string;
  /** optional note, e.g. who the link is for */
  m?: string;
}

export type InviteCheck =
  | { ok: true; payload: InvitePayload }
  | { ok: false; reason: "missing" | "invalid" | "expired" | "wrong-type" | "used" };

export const INVITE_TABLES: Record<string, string> = {
  inter: "esper_inter_registrations",
  intra: "esper_intra_registrations",
  open: "esper_open_registrations",
};

function secret(): string {
  const base =
    process.env.ESPER_INVITE_SECRET ||
    process.env.ESPER_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("No secret available to sign ESPER invite links");
  return createHmac("sha256", "esper-invite-v1").update(base).digest("hex");
}

const b64 = (buf: Buffer) => buf.toString("base64url");
const sign = (body: string) => b64(createHmac("sha256", secret()).update(body).digest());

export function createInviteToken(opts: {
  type: string;
  category?: string;
  hours?: number;
  note?: string;
}): string {
  const payload: InvitePayload = {
    t: opts.type,
    e: Date.now() + (opts.hours ?? 72) * 3600 * 1000,
    n: b64(randomBytes(9)),
  };
  if (opts.category) payload.c = opts.category;
  if (opts.note) payload.m = opts.note.slice(0, 60);
  const body = b64(Buffer.from(JSON.stringify(payload)));
  return `${body}.${sign(body)}`;
}

/** Checks signature, expiry and type. Does not check whether it was already used. */
export function verifyInviteToken(token: unknown, expectedType: string): InviteCheck {
  if (typeof token !== "string" || !token) return { ok: false, reason: "missing" };
  const [body, sig] = token.split(".");
  if (!body || !sig) return { ok: false, reason: "invalid" };
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "invalid" };
  }
  let payload: InvitePayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (!payload || typeof payload.e !== "number") return { ok: false, reason: "invalid" };
  if (Date.now() > payload.e) return { ok: false, reason: "expired" };
  if (payload.t !== expectedType) return { ok: false, reason: "wrong-type" };
  return { ok: true, payload };
}

/** True when a registration carrying this token has already been saved. */
export async function isInviteUsed(
  supabase: SupabaseClient,
  type: string,
  token: string
): Promise<boolean> {
  const table = INVITE_TABLES[type];
  if (!table) return true;
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq("submission_data->>inviteToken", token)
    .limit(1);
  if (error) {
    console.error("[esper/invite] Could not check invite usage:", error);
    return true; // fail closed
  }
  return (data?.length ?? 0) > 0;
}

/** Full check: signed, not expired, right type, and not used yet. */
export async function checkInvite(
  supabase: SupabaseClient,
  token: unknown,
  type: string
): Promise<InviteCheck> {
  const result = verifyInviteToken(token, type);
  if (!result.ok) return result;
  if (await isInviteUsed(supabase, type, token as string)) return { ok: false, reason: "used" };
  return result;
}

export const INVITE_ERROR_MESSAGES: Record<string, string> = {
  missing: "Registrations for this award category are now closed.",
  invalid: "This special submission link is not valid.",
  expired: "This special submission link has expired.",
  "wrong-type": "This special submission link is for a different award portal.",
  used: "This special submission link has already been used.",
};
