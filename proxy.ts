import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SITE_URL } from "@/lib/config";

const LOCALE_PATHS = [
  /^\/$/,
  /^\/about$/,
  /^\/work(?:\/.*)?$/,
  /^\/karo-lab$/,
  /^\/privacy$/,
  /^\/pl$/,
  /^\/pl\/.*$/,
];

function requestHost(request: NextRequest) {
  return (request.headers.get("host") ?? "").split(":")[0]?.toLowerCase() ?? "";
}

function needsLocaleRewrite(pathname: string) {
  return LOCALE_PATHS.some((pattern) => pattern.test(pathname));
}

/** *.vercel.app → canonical domain; bare EN paths → `/en/...`. */
export function proxy(request: NextRequest) {
  const host = requestHost(request);

  if (host.endsWith(".vercel.app")) {
    const dest = new URL(
      request.nextUrl.pathname + request.nextUrl.search,
      SITE_URL,
    );
    return NextResponse.redirect(dest, 308);
  }

  const { pathname } = request.nextUrl;

  if (!needsLocaleRewrite(pathname)) {
    return NextResponse.next();
  }

  if (pathname === "/pl" || pathname.startsWith("/pl/")) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = pathname === "/" ? "/en" : `/en${pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|assets/|favicon|icon-|.*\\.(?:svg|ico|png|jpg|jpeg|gif|webp|woff2?)$).*)",
  ],
};
