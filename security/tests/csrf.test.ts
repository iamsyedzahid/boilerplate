import { describe, expect, it } from "vitest";
import { isTrustedRequest, trustedOrigins } from "../src/csrf";

const allowed = trustedOrigins(["https://app.example", "https://admin.app.example:8443"]);

function request(method: string, headers: Record<string, string> = {}): Request {
  return new Request("https://app.example/action", { method, headers });
}

describe("trustedOrigins", () => {
  it("normalises case and default ports", () => {
    expect([...trustedOrigins(["HTTPS://App.Example:443", "http://localhost:3000"])]).toEqual(["https://app.example", "http://localhost:3000"]);
  });

  it.each(["app.example", "https://app.example/path", "https://user@app.example", "https://app.example?x", "null", "file:///x", "data:,x"])(
    "refuses %j",
    (origin) => {
      expect(() => trustedOrigins([origin])).toThrow(RangeError);
    },
  );
});

describe("isTrustedRequest", () => {
  it.each(["GET", "HEAD", "OPTIONS", "get"])("lets safe method %s through", (method) => {
    expect(isTrustedRequest(request(method, { origin: "https://evil.example" }), allowed)).toBe(true);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "post"])("accepts %s from an allowed origin", (method) => {
    expect(isTrustedRequest(request(method, { origin: "https://app.example" }), allowed)).toBe(true);
    expect(isTrustedRequest({ method, headers: new Headers({ origin: "https://admin.app.example:8443" }) }, allowed)).toBe(true);
  });

  it.each([
    ["cross-site origin", { origin: "https://evil.example" }],
    ["sibling subdomain", { origin: "https://evil.app.example" }],
    ["suffix trick", { origin: "https://app.example.evil.example" }],
    ["prefix trick", { origin: "https://evilapp.example" }],
    ["http downgrade", { origin: "http://app.example" }],
    ["other port", { origin: "https://app.example:8443" }],
    ["null origin", { origin: "null" }],
    ["origin with path", { origin: "https://app.example/x" }],
    ["garbage origin", { origin: "not a url" }],
    ["origin wins over same-origin fetch metadata", { origin: "https://evil.example", "sec-fetch-site": "same-origin" }],
    ["no headers", {}],
    ["cross-site fetch metadata", { "sec-fetch-site": "cross-site" }],
    ["same-site fetch metadata", { "sec-fetch-site": "same-site" }],
    ["user-initiated navigation", { "sec-fetch-site": "none" }],
  ])("refuses POST with %s", (_label, headers) => {
    expect(isTrustedRequest(request("POST", headers as Record<string, string>), allowed)).toBe(false);
  });

  it("accepts POST without Origin when fetch metadata says same-origin", () => {
    expect(isTrustedRequest(request("POST", { "sec-fetch-site": "same-origin" }), allowed)).toBe(true);
  });

  it("refuses unknown methods by default", () => {
    expect(isTrustedRequest(request("PROPFIND"), allowed)).toBe(false);
  });
});
