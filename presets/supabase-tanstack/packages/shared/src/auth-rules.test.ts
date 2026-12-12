import { describe, expect, it } from "vitest";
import { hasStaffRole, isRecentMfa, isRecentSignIn, parseAmr } from "./auth-rules";

const now = Date.UTC(2026, 0, 1, 12, 0, 0);
const secondsAgo = (s: number) => Math.floor(now / 1000) - s;

describe("isRecentSignIn", () => {
  it("accepts a password sign-in inside the window", () => {
    expect(isRecentSignIn([{ method: "password", timestamp: secondsAgo(60) }], now, 10)).toBe(true);
  });
  it("refuses one outside the window", () => {
    expect(isRecentSignIn([{ method: "password", timestamp: secondsAgo(11 * 60) }], now, 10)).toBe(
      false,
    );
  });
  it("does not count a TOTP step as a sign-in", () => {
    expect(isRecentSignIn([{ method: "totp", timestamp: secondsAgo(1) }], now, 10)).toBe(false);
  });
});

describe("isRecentMfa", () => {
  it("uses the newest TOTP entry", () => {
    const amr = [
      { method: "totp", timestamp: secondsAgo(13 * 3600) },
      { method: "totp", timestamp: secondsAgo(60) },
    ];
    expect(isRecentMfa(amr, now, 12)).toBe(true);
  });
});

describe("parseAmr", () => {
  it("drops malformed entries", () => {
    expect(parseAmr([{ method: "password", timestamp: 1 }, { method: 2 }, null, "x"])).toEqual([
      { method: "password", timestamp: 1 },
    ]);
    expect(parseAmr("password")).toEqual([]);
  });
});

describe("hasStaffRole", () => {
  it("lets admins through any staff check", () => {
    expect(hasStaffRole(["admin"], "moderator")).toBe(true);
    expect(hasStaffRole(["moderator"], "admin")).toBe(false);
    expect(hasStaffRole(["user"], "moderator")).toBe(false);
  });
});
