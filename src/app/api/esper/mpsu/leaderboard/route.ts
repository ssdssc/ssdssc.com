import { NextResponse } from "next/server";
import { publicScores } from "@/lib/mpsu";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // a visit may start a new read of the votes

/** Public scores. The open page asks with ?watch, the timer without it. Cached for 10 seconds, so many viewers cost one database read. */
export async function GET(request: Request) {
  try {
    return NextResponse.json(await publicScores(new URL(request.url).searchParams.has("watch")), {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=10, stale-while-revalidate=20" },
    });
  } catch (error) {
    console.error("[mpsu/leaderboard]", error);
    return NextResponse.json({ error: "Could not load the scores" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
