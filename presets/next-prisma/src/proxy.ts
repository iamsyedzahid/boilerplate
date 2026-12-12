import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy, isTrustedRequest } from "@/lib/security-headers";

export function proxy(request: NextRequest) {
  // Read directly: this runs outside the React server layer, where env/server.ts
  // (server-only) cannot be imported. The variable is validated there on first request.
  const appOrigin = new URL(process.env.APP_URL ?? "").origin;
  const trusted = isTrustedRequest({
    method: request.method,
    origin: request.headers.get("origin"),
    secFetchSite: request.headers.get("sec-fetch-site"),
    appOrigin,
  });
  if (!trusted) return new NextResponse(null, { status: 403 });

  // API responses set their own headers (the avatar route sends a sandboxing CSP).
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();

  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const csp = contentSecurityPolicy(nonce, {
    dev: process.env.NODE_ENV === "development",
    https: appOrigin.startsWith("https://"),
  });
  // Next.js reads the nonce from the request's CSP header and adds it to its own scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
