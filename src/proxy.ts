import { clerkMiddleware } from "@clerk/nextjs/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isPrivateAdminPath } from "@/lib/ui-layout-admin-policy";
import {
  isLayoutVisitorId,
  LAYOUT_VISITOR_COOKIE,
  LAYOUT_VISITOR_HEADER,
} from "@/lib/workspace-layout-visitor";

const productionHosts = new Set(["civicresultmaps.org", "www.civicresultmaps.org"]);
const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);

function visitorId(request: NextRequest) {
  const existing = request.cookies.get(LAYOUT_VISITOR_COOKIE)?.value;
  return existing && isLayoutVisitorId(existing) ? existing : crypto.randomUUID();
}

function responseWithVisitor(request: NextRequest, id: string) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(LAYOUT_VISITOR_HEADER, id);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (process.env.VERCEL_ENV === "preview" ||
    (request.nextUrl.search && ["/compare", "/readiness", "/security", "/equipment", "/equipment/compare", "/district-compactness"].includes(request.nextUrl.pathname))) {
    response.headers.set("X-Robots-Tag", "noindex, follow");
  }
  const existing = request.cookies.get(LAYOUT_VISITOR_COOKIE)?.value;
  if (!existing || !isLayoutVisitorId(existing)) {
    response.cookies.set(LAYOUT_VISITOR_COOKIE, id, {
      httpOnly: true,
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  return response;
}

const authenticatedProxy = clerkConfigured
  ? clerkMiddleware(async (auth, request) => {
      if ((request.nextUrl.pathname.startsWith("/admin/layout") || request.nextUrl.pathname.startsWith("/admin/connections")) && !request.nextUrl.pathname.startsWith("/admin/sign-in")) {
        await auth.protect();
      }
      const id = visitorId(request);
      return responseWithVisitor(request, id);
    })
  : null;

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const host = request.headers.get("host")?.split(":")[0] ?? "";

  if (host === "civicresultmaps.org" || (productionHosts.has(host) && forwardedProto === "http")) {
    const secureUrl = request.nextUrl.clone();
    secureUrl.protocol = "https:";
    secureUrl.hostname = "www.civicresultmaps.org";
    secureUrl.port = "";
    return NextResponse.redirect(secureUrl, 308);
  }

  // The standalone publisher document has neither a workspace nor a layout visitor.
  if (request.nextUrl.pathname === "/embed/map") {
    const response = NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, follow");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  if (authenticatedProxy && (isPrivateAdminPath(request.nextUrl.pathname) || request.nextUrl.pathname.startsWith("/api/admin/connections"))) {
    const response = await authenticatedProxy(request, event);
    if (response) return response;
  }
  // These public registry pages are shared ISR output, never a workspace or admin
  // surface. Assign layout visitors when they actually reach a personalized route.
  if (request.nextUrl.pathname === "/api/county-social-card" ||
    /^\/counties\/[a-z0-9-]+\/[a-z0-9-]+\/?$/.test(request.nextUrl.pathname)) {
    const response = NextResponse.next();
    if (process.env.VERCEL_ENV === "preview") response.headers.set("X-Robots-Tag", "noindex, follow");
    return response;
  }
  const id = visitorId(request);
  return responseWithVisitor(request, id);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
