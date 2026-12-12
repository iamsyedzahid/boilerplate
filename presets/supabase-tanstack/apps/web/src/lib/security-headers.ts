/** Sent on every response, including built files that Nitro serves before Start runs. */
export const BASE_SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
} as const;

/**
 * Page and /api policy. Only this origin's files run, plus inline scripts carrying the per-request
 * nonce (the router's hydration data), so injected markup cannot run script. `supabaseOrigin` is
 * where the browser client talks to Auth and the database.
 */
export function contentSecurityPolicy(nonce: string, supabaseOrigin: string) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self'",
    // data: is the TOTP QR code, which is only ever shown through <img>; photos come via /api.
    "img-src 'self' data:",
    `connect-src 'self' ${supabaseOrigin}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** 128 random bits, base64, as CSP nonces require. */
export function createNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
