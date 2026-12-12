import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, isTrustedRequest, staticSecurityHeaders } from "@/lib/security-headers";

const appOrigin = "https://app.example.com";

describe("contentSecurityPolicy", () => {
  const production = contentSecurityPolicy("abc123", { dev: false, https: true });

  it("allows scripts only by nonce in production", () => {
    expect(production).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(production).not.toContain("unsafe-eval");
    expect(production).not.toContain("unsafe-inline");
  });

  it("forbids framing, plugins and base-tag hijacking", () => {
    expect(production).toContain("frame-ancestors 'none'");
    expect(production).toContain("object-src 'none'");
    expect(production).toContain("base-uri 'self'");
    expect(production).toContain("form-action 'self'");
  });

  it("upgrades insecure requests only on an https origin", () => {
    expect(production).toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy("abc123", { dev: false, https: false })).not.toContain("upgrade-insecure-requests");
  });
});

describe("staticSecurityHeaders", () => {
  const headers = Object.fromEntries(staticSecurityHeaders.map(({ key, value }) => [key, value]));

  it("sets HSTS, nosniff, referrer and permissions policies", () => {
    expect(headers["Strict-Transport-Security"]).toMatch(/max-age=\d{8}/);
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
  });
});

describe("isTrustedRequest", () => {
  const base = { appOrigin, secFetchSite: null };

  it("lets safe methods through from anywhere", () => {
    expect(isTrustedRequest({ ...base, method: "GET", origin: "https://evil.example" })).toBe(true);
  });

  it("accepts a same-origin mutation", () => {
    expect(isTrustedRequest({ ...base, method: "POST", origin: appOrigin })).toBe(true);
  });

  it.each(["https://evil.example", "https://app.example.com.evil.example", "null", "http://app.example.com"])(
    "refuses a mutation from %s",
    (origin) => {
      expect(isTrustedRequest({ ...base, method: "POST", origin })).toBe(false);
    },
  );

  it("accepts a missing Origin only with Sec-Fetch-Site same-origin", () => {
    expect(isTrustedRequest({ appOrigin, method: "POST", origin: null, secFetchSite: "same-origin" })).toBe(true);
    expect(isTrustedRequest({ appOrigin, method: "POST", origin: null, secFetchSite: "cross-site" })).toBe(false);
    expect(isTrustedRequest({ appOrigin, method: "DELETE", origin: null, secFetchSite: null })).toBe(false);
  });
});
