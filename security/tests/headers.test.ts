import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, createNonce, permissionsPolicy, securityHeaders } from "../src/headers";

const nonce = "abcdefghijklmnopqrstuv==";

function directives(policy: string): Map<string, string> {
  return new Map(
    policy.split("; ").map((directive) => {
      const [name, ...sources] = directive.split(" ");
      return [name ?? "", sources.join(" ")];
    }),
  );
}

describe("createNonce", () => {
  it("returns 16 random bytes as base64, different every call", () => {
    const values = new Set(Array.from({ length: 100 }, createNonce));
    expect(values.size).toBe(100);
    for (const value of values) {
      expect(value).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(() => contentSecurityPolicy({ nonce: value })).not.toThrow();
    }
  });
});

describe("contentSecurityPolicy", () => {
  it("builds a strict production policy", () => {
    const csp = directives(contentSecurityPolicy({ nonce }));
    expect(csp.get("script-src")).toBe(`'nonce-${nonce}' 'strict-dynamic' 'self'`);
    expect(csp.get("style-src")).toBe(`'self' 'nonce-${nonce}'`);
    expect(csp.get("object-src")).toBe("'none'");
    expect(csp.get("base-uri")).toBe("'none'");
    expect(csp.get("frame-ancestors")).toBe("'none'");
    expect(csp.get("frame-src")).toBe("'none'");
    expect(csp.has("upgrade-insecure-requests")).toBe(true);
    expect(contentSecurityPolicy({ nonce })).not.toMatch(/unsafe-(eval|inline)/);
  });

  it("loosens only what development servers need", () => {
    const csp = directives(contentSecurityPolicy({ nonce, dev: true, upgradeInsecureRequests: false }));
    expect(csp.get("script-src")).toContain("'unsafe-eval'");
    expect(csp.get("style-src")).toBe("'self' 'unsafe-inline'");
    expect(csp.get("connect-src")).toBe("'self' ws:");
    expect(csp.has("upgrade-insecure-requests")).toBe(false);
  });

  it("adds checked extra sources and replaces 'none'", () => {
    const csp = directives(
      contentSecurityPolicy({
        nonce,
        extraSources: { "img-src": ["https://images.example", "blob:"], "frame-src": ["https://*.video.example"] },
        frameAncestors: ["'self'", "https://partner.example"],
      }),
    );
    expect(csp.get("img-src")).toBe("'self' data: https://images.example blob:");
    expect(csp.get("frame-src")).toBe("https://*.video.example");
    expect(csp.get("frame-ancestors")).toBe("'self' https://partner.example");
  });

  it.each([
    "https://a.example; script-src *",
    "https://a.example,script-src *",
    "https://a.example\r\nSet-Cookie: x=y",
    "https://a.example\nX: y",
    "'unsafe-hashes",
    "'nonce-attacker'",
    "https://a.example 'unsafe-eval'",
    "",
    "\"https://a.example\"",
  ])("refuses source %j", (source) => {
    expect(() => contentSecurityPolicy({ nonce, extraSources: { "connect-src": [source] } })).toThrow(RangeError);
    expect(() => contentSecurityPolicy({ nonce, frameAncestors: [source] })).toThrow(RangeError);
  });

  it.each(["short", "abc'; script-src *; '", "a".repeat(15), "abcdefghijklmnopq\r\nX: y", ""])("refuses nonce %j", (bad) => {
    expect(() => contentSecurityPolicy({ nonce: bad })).toThrow(RangeError);
  });

  it("checks the report group name", () => {
    expect(contentSecurityPolicy({ nonce, reportTo: "csp" })).toContain("report-to csp");
    expect(() => contentSecurityPolicy({ nonce, reportTo: "csp; script-src *" })).toThrow(RangeError);
  });
});

describe("permissionsPolicy", () => {
  it("disables powerful features by default", () => {
    const policy = permissionsPolicy();
    expect(policy).toContain("camera=()");
    expect(policy).toContain("microphone=()");
    expect(policy).toContain("geolocation=()");
    expect(policy).toContain("browsing-topics=()");
  });

  it("allows overrides", () => {
    expect(permissionsPolicy({ camera: "self" })).toContain("camera=(self)");
    expect(permissionsPolicy({ payment: '"https://pay.example"' })).toContain('payment=("https://pay.example")');
  });

  it.each([
    [{ "camera\r\nX": "" }],
    [{ "camera=(self), microphone": "" }],
    [{ camera: '"a"\r\nX: y' as `"${string}"` }],
    [{ camera: '"a"), microphone=(*' as `"${string}"` }],
  ])("refuses injection %j", (overrides) => {
    expect(() => permissionsPolicy(overrides as Record<string, "self">)).toThrow(RangeError);
  });
});

describe("securityHeaders", () => {
  it("returns a plain record with every header", () => {
    const headers = securityHeaders({ nonce });
    expect(Object.getPrototypeOf(headers)).toBe(Object.prototype);
    expect(headers).toMatchObject({
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Permitted-Cross-Domain-Policies": "none",
    });
    expect(headers["Content-Security-Policy"]).toContain(`'nonce-${nonce}'`);
    expect(headers["Permissions-Policy"]).toContain("camera=()");
  });

  it("is accepted by the Fetch Headers class, so no value contains CR or LF", () => {
    const headers = new Headers(securityHeaders({ nonce }));
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    for (const value of Object.values(securityHeaders({ nonce }))) expect(value).not.toMatch(/[\r\n]/);
  });

  it("supports preload, disabling HSTS and other CORP values", () => {
    expect(securityHeaders({ nonce, hsts: { maxAgeSeconds: 31_536_000, includeSubDomains: true, preload: true } })["Strict-Transport-Security"]).toBe(
      "max-age=31536000; includeSubDomains; preload",
    );
    expect(securityHeaders({ nonce, hsts: false })["Strict-Transport-Security"]).toBeUndefined();
    expect(securityHeaders({ nonce, crossOriginResourcePolicy: "same-site" })["Cross-Origin-Resource-Policy"]).toBe("same-site");
    expect(() => securityHeaders({ nonce, hsts: { maxAgeSeconds: -1, includeSubDomains: false, preload: false } })).toThrow(RangeError);
  });

  it("uses SAMEORIGIN for old browsers when framing is allowed", () => {
    expect(securityHeaders({ nonce, frameAncestors: ["'self'"] })["X-Frame-Options"]).toBe("SAMEORIGIN");
  });
});
