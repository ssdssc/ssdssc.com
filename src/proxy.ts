import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isSitePaused } from "@/config/sitePause";

export function proxy(request: NextRequest) {
  if (!isSitePaused()) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  // Keep Next.js internals, API routes, /paused itself, and static assets (except .html pages) accessible
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname === "/paused" ||
    /\.(?!html$)[a-zA-Z0-9]+$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = "/paused";
  const response = NextResponse.rewrite(url);
  response.headers.set("Cache-Control", "no-store, must-revalidate");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
