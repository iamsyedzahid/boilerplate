import { describe, expect, it } from "vitest";
import { BASE_SECURITY_HEADERS, contentSecurityPolicy, createNonce } from "./security-headers";

describe("security headers", () => {
  it("cover transport, sniffing, referrer, framing and device APIs", () => {
    expect(BASE_SECURITY_HEADERS).toMatchObject({
      "Strict-Transport-Security": expect.stringContaining("max-age="),
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": expect.stringContaining("camera=()"),
    });
  });

  it("build a strict CSP with the request nonce and no unsafe sources", () => {
    const csp = contentSecurityPolicy("abc123", "https://db.example.test");
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self' https://db.example.test");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("make a new 128-bit nonce each time", () => {
    const a = createNonce();
    expect(atob(a)).toHaveLength(16);
    expect(createNonce()).not.toBe(a);
  });
});
