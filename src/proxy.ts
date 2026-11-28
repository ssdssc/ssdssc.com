import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isSitePaused } from "@/config/sitePause";
import { buildPausedHtml } from "@/lib/pausedHtml";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Always serve the lightweight paused HTML directly on /paused preview too
  if (pathname === "/paused") {
    return new NextResponse(buildPausedHtml(), {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, must-revalidate",
      },
    });
  }

  if (!isSitePaused()) {
    return NextResponse.next();
  }

  // Keep Next.js internals, API routes, and non-HTML static assets untouched
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    /\.(?!html$)[a-zA-Z0-9]+$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  return new NextResponse(buildPausedHtml(), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, must-revalidate",
    },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
