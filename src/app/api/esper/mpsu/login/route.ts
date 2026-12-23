import { NextResponse } from "next/server";
import { clearedCookie, isSameSite, login } from "@/lib/mpsu";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!isSameSite(request)) return NextResponse.json({ error: "Blocked" }, { status: 403, headers: noStore });
  try {
    const input = await request.json().catch(() => null);
    const { status, body, cookie } = await login(request, input?.pin);
    return NextResponse.json(body, { status, headers: { ...noStore, ...(cookie && { "Set-Cookie": cookie }) } });
  } catch (error) {
    console.error("[mpsu/login]", error);
    return NextResponse.json({ error: "Could not check the PIN. Try again." }, { status: 500, headers: noStore });
  }
}

export async function DELETE(request: Request) {
  if (!isSameSite(request)) return NextResponse.json({ error: "Blocked" }, { status: 403, headers: noStore });
  return NextResponse.json({ ok: true }, { headers: { ...noStore, "Set-Cookie": clearedCookie } });
}
