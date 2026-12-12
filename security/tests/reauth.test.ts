import { describe, expect, it } from "vitest";
import { authTimeFromClaims, isRecentSignIn, requireRecentSignIn } from "../src/reauth";

const now = new Date("2026-01-01T12:00:00Z");
const minutes = (count: number) => count * 60_000;
const ago = (ms: number) => new Date(now.getTime() - ms);

describe("isRecentSignIn", () => {
  it.each([
    [ago(0), true],
    [ago(minutes(4)), true],
    [ago(minutes(5)), false],
    [ago(minutes(60)), false],
    [new Date(now.getTime() + 30_000), true],
    [new Date(now.getTime() + minutes(5)), false],
    [new Date("invalid"), false],
    [null, false],
    [undefined, false],
    [Number.NaN, false],
    [now.getTime() - 1000, true],
  ])("%s -> %s", (signedInAt, expected) => {
    expect(isRecentSignIn(signedInAt, { maxAgeMs: minutes(5), now })).toBe(expected);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("refuses maxAgeMs %s", (maxAgeMs) => {
    expect(() => isRecentSignIn(now, { maxAgeMs, now })).toThrow(RangeError);
  });

  it("honours a custom clock skew", () => {
    expect(isRecentSignIn(new Date(now.getTime() + 2000), { maxAgeMs: minutes(5), now, clockSkewMs: 0 })).toBe(false);
  });
});

describe("authTimeFromClaims", () => {
  it("reads auth_time in seconds", () => {
    expect(authTimeFromClaims({ auth_time: 1_700_000_000 })?.toISOString()).toBe("2023-11-14T22:13:20.000Z");
  });

  it.each([{}, { iat: 1_700_000_000 }, { auth_time: "1700000000" }, { auth_time: 1.5 }, { auth_time: -1 }, { auth_time: null }])("ignores %j", (claims) => {
    expect(authTimeFromClaims(claims)).toBeNull();
  });
});

describe("requireRecentSignIn", () => {
  const options = { maxAgeMs: minutes(5), now, requireSecondFactor: true };

  it("passes a recent two-step sign-in", () => {
    expect(requireRecentSignIn({ signedInAt: ago(1000), secondFactor: true }, options)).toEqual({ ok: true });
  });

  it.each([
    [{ signedInAt: ago(1000), secondFactor: false }],
    [{ signedInAt: ago(1000), secondFactor: null }],
    [{ signedInAt: ago(minutes(10)), secondFactor: true }],
    [{ signedInAt: null, secondFactor: true }],
  ])("requires reauth for %j", (session) => {
    expect(requireRecentSignIn(session, options)).toEqual({ ok: false, reason: "reauth_required" });
  });

  it("skips the second-factor check when not required", () => {
    expect(requireRecentSignIn({ signedInAt: ago(1000), secondFactor: false }, { ...options, requireSecondFactor: false })).toEqual({ ok: true });
  });
});
