import { getToken } from "next-auth/jwt";
import { NextRequest, NextResponse } from "next/server";
import { FREE_PLAN } from "@/lib/subscription";

const PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/subscribe",
  "/api/auth",
  "/api/billing/webhook",
  "/api/integrations/wahoo/webhook",
  "/_next",
  "/favicon.ico",
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Bearer-token agent API (reads and coach-analysis writes).
  // Session middleware must not redirect it to /login.
  const isAgentApi =
    pathname === "/api/agent" || pathname.startsWith("/api/agent/");

  if (isAgentApi || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const token = await getToken({ req });

  if (!token) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const status = token.subscriptionStatus as string | undefined;
  const trialEndsAt = token.trialEndsAt
    ? new Date(token.trialEndsAt as string)
    : null;

  const isActive =
    FREE_PLAN ||
    status === "active" ||
    (status === "trialing" && trialEndsAt != null && trialEndsAt > new Date());

  // Admin routes — require role = "admin"
  if (pathname.startsWith("/admin") || pathname.startsWith("/api/admin")) {
    if (token.role !== "admin") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }
    return NextResponse.next();
  }

  if (!isActive && token.role !== "admin") {
    return NextResponse.redirect(new URL("/subscribe", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
