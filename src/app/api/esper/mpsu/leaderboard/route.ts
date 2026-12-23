import { NextResponse } from "next/server";
import { readState } from "@/lib/mpsu";

export const dynamic = "force-dynamic";

/** Public scores. Cached for a few seconds, so many viewers cost one database read. */
export async function GET() {
  try {
    const state = await readState("public");
    return NextResponse.json(state?.value ?? { notStarted: true }, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=4, stale-while-revalidate=10" },
    });
  } catch (error) {
    console.error("[mpsu/leaderboard]", error);
    return NextResponse.json({ error: "Could not load the scores" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
