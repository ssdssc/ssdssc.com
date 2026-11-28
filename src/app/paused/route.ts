import { NextResponse } from "next/server";
import { buildPausedHtml } from "@/lib/pausedHtml";

export const dynamic = "force-dynamic";

export function GET() {
  return new NextResponse(buildPausedHtml(), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, must-revalidate",
    },
  });
}
