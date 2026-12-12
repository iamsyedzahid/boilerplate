// Shared by next.config.ts (static headers) and src/proxy.ts (per-request CSP
// and origin check), and kept framework-free so the rules are unit tested.

export const staticSecurityHeaders: ReadonlyArray<{ key: string; value: string }> = [
  // Browsers ignore HSTS over plain http, so this is harmless in development.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Older browsers that ignore CSP frame-ancestors still honour this.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

export function contentSecurityPolicy(nonce: string, options: { dev: boolean; https: boolean }): string {
  const { dev } = options;
  const directives = [
    "default-src 'self'",
    // React needs eval only in development, to rebuild server error stacks.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // The development overlay injects inline styles; production styles are files.
    `style-src 'self'${dev ? " 'unsafe-inline'" : ` 'nonce-${nonce}'`}`,
    "img-src 'self'",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Upgrading on a plain-http origin would point same-origin assets at https and break them.
    ...(options.https ? ["upgrade-insecure-requests"] : []),
  ];
  return directives.join("; ");
}

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

// Cookies are SameSite=Lax, and this check also refuses cross-site mutations
// from same-site subdomains and old browsers. Browsers always send Origin on
// cross-origin POSTs, so a missing Origin is accepted only with
// Sec-Fetch-Site: same-origin.
export function isTrustedRequest(request: {
  method: string;
  origin: string | null;
  secFetchSite: string | null;
  appOrigin: string;
}): boolean {
  if (safeMethods.has(request.method.toUpperCase())) return true;
  if (request.origin !== null) return request.origin === request.appOrigin;
  return request.secFetchSite === "same-origin";
}
