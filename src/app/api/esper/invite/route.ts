import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { checkInvite, INVITE_ERROR_MESSAGES } from "@/lib/esperInvite";

export const dynamic = "force-dynamic";

/** GET /api/esper/invite?type=inter&token=... → whether a special submission link can still be used. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  const rawType = (searchParams.get("type") || "").toLowerCase();
  const type = rawType === "popular" ? "inter" : rawType;

  const rawUrl = process.env.ESPER_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseUrl =
    rawUrl && rawUrl.startsWith("http") ? rawUrl : "https://fdvjeotonmwizfgakeiq.supabase.co";
  const supabaseKey =
    process.env.ESPER_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseKey) {
    return NextResponse.json({ valid: false, message: "Server misconfiguration." }, { status: 500 });
  }

  const result = await checkInvite(createClient(supabaseUrl, supabaseKey), token, type);
  if (!result.ok) {
    return NextResponse.json(
      { valid: false, reason: result.reason, message: INVITE_ERROR_MESSAGES[result.reason] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(
    { valid: true, category: result.payload.c || null, expiresAt: result.payload.e },
    { headers: { "Cache-Control": "no-store" } }
  );
}
