import { describe, expect, it } from "vitest";
import { assertSecureCookie, clearSessionCookie, cookieProblems, InsecureCookieError, serializeCookie, sessionCookie } from "../src/cookies";

describe("sessionCookie", () => {
  it("uses __Host- and every protective attribute in production", () => {
    expect(sessionCookie({ name: "session", value: "abc123", maxAgeSeconds: 3600, production: true })).toBe(
      "__Host-session=abc123; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Lax",
    );
  });

  it("drops the prefix and Secure on local http", () => {
    expect(sessionCookie({ name: "session", value: "abc", production: false })).toBe("session=abc; Path=/; HttpOnly; SameSite=Lax");
  });

  it("supports Strict", () => {
    expect(sessionCookie({ name: "s", value: "v", sameSite: "Strict", production: true })).toContain("SameSite=Strict");
  });

  it("clears with Max-Age=0 and the same name", () => {
    expect(clearSessionCookie("session", true)).toBe("__Host-session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
  });

  it.each([
    ["CRLF in value", "abc\r\nSet-Cookie: admin=1"],
    ["semicolon in value", "abc; Domain=evil.example"],
    ["space in value", "a b"],
    ["comma in value", "a,b"],
    ["quote in value", 'a"b'],
    ["non-ASCII value", "caf\u00e9"],
  ])("refuses %s", (_label, value) => {
    expect(() => sessionCookie({ name: "session", value, production: true })).toThrow(InsecureCookieError);
  });

  it.each(["se ssion", "session;", "sess\r\nion", "a=b", "", "s\u00e9"])("refuses name %j", (name) => {
    expect(() => sessionCookie({ name, value: "v", production: true })).toThrow(InsecureCookieError);
  });
});

describe("cookieProblems", () => {
  const base = { name: "session", value: "v" };

  it("accepts the secure defaults", () => {
    expect(cookieProblems(base, true)).toEqual([]);
  });

  it.each([
    [{ httpOnly: false }, /HttpOnly/],
    [{ secure: false }, /Secure in production/],
    [{ sameSite: "None" as const }, /Lax or Strict/],
  ])("refuses %j in production only", (override, message) => {
    expect(cookieProblems({ ...base, ...override }, true).join()).toMatch(message);
    expect(cookieProblems({ ...base, ...override, secure: true }, false).filter((p) => p.includes("production"))).toEqual([]);
  });

  it("refuses SameSite=None without Secure everywhere", () => {
    expect(cookieProblems({ ...base, sameSite: "None", secure: false }, false)).toContain("SameSite=None requires Secure");
  });

  it.each([
    [{ name: "__Host-s", secure: false }],
    [{ name: "__Host-s", path: "/app" }],
    [{ name: "__Host-s", domain: "app.example" }],
    [{ name: "__Secure-s", secure: false }],
  ])("enforces prefix rules for %j", (override) => {
    expect(cookieProblems({ ...base, ...override }, false).join()).toMatch(/__(Host|Secure)-/);
  });

  it.each([
    [{ path: "app" }],
    [{ path: "/a;Domain=evil.example" }],
    [{ path: "/a\r\nX: y" }],
    [{ domain: "evil.example; Secure" }],
    [{ domain: "-bad.example" }],
    [{ maxAgeSeconds: -1 }],
    [{ maxAgeSeconds: 1.5 }],
    [{ maxAgeSeconds: Number.NaN }],
  ])("refuses attribute %j", (override) => {
    expect(cookieProblems({ ...base, ...override }, false).length).toBeGreaterThan(0);
  });

  it("reports every problem at once", () => {
    const problems = cookieProblems({ name: "__Host-s", value: "a b", httpOnly: false, secure: false, sameSite: "None" }, true);
    expect(problems.length).toBeGreaterThanOrEqual(5);
    expect(() => assertSecureCookie({ name: "__Host-s", value: "a b" }, true)).toThrow(/value/);
  });

  it("serialises a Domain cookie when asked", () => {
    expect(serializeCookie({ ...base, domain: "app.example" }, true)).toBe("session=v; Path=/; Domain=app.example; HttpOnly; Secure; SameSite=Lax");
  });

  it("produces values the Fetch Headers class accepts", () => {
    const headers = new Headers();
    headers.append("Set-Cookie", sessionCookie({ name: "s", value: "v", production: true }));
    expect(headers.getSetCookie()).toHaveLength(1);
  });
});
