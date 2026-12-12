import { describe, expect, it } from "vitest";
import { isRecentSignIn, reauthPath, sensitiveAuthPaths } from "@/lib/reauth";

const now = new Date("2026-06-01T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

describe("isRecentSignIn", () => {
  it("accepts a session created inside the window", () => {
    expect(isRecentSignIn(minutesAgo(9), 10, now)).toBe(true);
  });

  it("refuses a session at or past the window", () => {
    expect(isRecentSignIn(minutesAgo(10), 10, now)).toBe(false);
    expect(isRecentSignIn(minutesAgo(60 * 24), 10, now)).toBe(false);
  });

  it("refuses a creation time in the future", () => {
    expect(isRecentSignIn(minutesAgo(-1), 10, now)).toBe(false);
  });
});

describe("sensitiveAuthPaths", () => {
  it.each(["/change-password", "/change-email", "/two-factor/enable", "/two-factor/disable", "/revoke-other-sessions", "/revoke-session", "/delete-user"])(
    "gates %s",
    (path) => {
      expect(sensitiveAuthPaths.has(path)).toBe(true);
    },
  );

  it("leaves sign-in and the second-factor check open", () => {
    expect(sensitiveAuthPaths.has("/sign-in/email")).toBe(false);
    expect(sensitiveAuthPaths.has("/two-factor/verify-totp")).toBe(false);
  });
});

describe("reauthPath", () => {
  it("carries a same-origin return path", () => {
    expect(reauthPath("/admin/users")).toBe("/reauth?next=%2Fadmin%2Fusers");
  });

  it("drops an off-site return path", () => {
    expect(reauthPath("//evil.example.com")).toBe("/reauth?next=%2Faccount");
  });
});
