import { NextResponse } from "next/server";
import { adminPage, historyPage, isSameSite, runCommand, type ApiResult } from "@/lib/mpsu";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // linking a number and posting polls go on after the answer

async function reply(work: () => Promise<ApiResult>) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const { status, body } = await work();
    return NextResponse.json(body, { status, headers });
  } catch (error) {
    console.error("[mpsu/admin]", error);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500, headers });
  }
}

export async function GET(request: Request) {
  const after = new URL(request.url).searchParams.get("history");
  return reply(() => (after === null ? adminPage(request) : historyPage(request, after)));
}

export async function POST(request: Request) {
  if (!isSameSite(request)) return NextResponse.json({ error: "Blocked" }, { status: 403 });
  return reply(async () => runCommand(request, (await request.json().catch(() => null)) ?? {}));
}
