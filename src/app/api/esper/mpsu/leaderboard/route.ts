import { NextResponse } from "next/server";
import { publicScores } from "@/lib/mpsu";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // a visit may start a new read of the votes

/** Public scores. Cached for 10 seconds, so many viewers cost one database read. */
export async function GET() {
  try {
    return NextResponse.json(await publicScores(), {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=10, stale-while-revalidate=20" },
    });
  } catch (error) {
    console.error("[mpsu/leaderboard]", error);
    return NextResponse.json({ error: "Could not load the scores" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
