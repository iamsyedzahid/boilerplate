import { beforeEach, describe, expect, it } from "vitest";
import { avatarFile, changeEmail, changePassword, changeTwoStep, endSessions } from "./account";
import { listUsers, setRole, setSuspended } from "./admin";
import type { AuthContext } from "./auth";

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** A context whose role lookup answers `role`; no other network call is reachable in these tests. */
function ctx(over: Partial<AuthContext> & { role?: string | null } = {}): AuthContext {
  const { role = null, ...rest } = over;
  const roleQuery = {
    select: () => roleQuery,
    eq: () => roleQuery,
    maybeSingle: async () => ({ data: role ? { role } : null, error: null }),
  };
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    token: "t",
    aal: "aal1",
    amr: [{ method: "password", timestamp: nowSeconds() - 3600 }],
    hasVerifiedFactor: false,
    factors: [],
    supabase: { from: () => roleQuery } as unknown as AuthContext["supabase"],
    ...rest,
  };
}

const staleStaff = () =>
  ctx({
    role: "admin",
    aal: "aal2",
    hasVerifiedFactor: true,
    amr: [
      { method: "password", timestamp: nowSeconds() - 3600 },
      { method: "totp", timestamp: nowSeconds() - 60 },
    ],
  });

beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "http://127.0.0.1:54321",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_0123456789abcdef",
    SUPABASE_SECRET_KEY: "sb_secret_0123456789abcdefghij",
    RECENT_SIGN_IN_MINUTES: "10",
  });
});

describe("recent sign-in is required on the server for", () => {
  it.each([
    ["email change", () => changeEmail(ctx(), { email: "new@example.test" })],
    ["password change", () => changePassword(ctx(), { password: "a-new-password" })],
    ["authenticator enrol", () => changeTwoStep(ctx(), { action: "enroll" })],
    [
      "authenticator removal",
      () =>
        changeTwoStep(ctx(), {
          action: "unenroll",
          factorId: "00000000-0000-4000-8000-000000000002",
        }),
    ],
    ["ending sessions", () => endSessions(ctx(), { scope: "others" })],
  ])("%s", async (_name, action) => {
    await expect(action()).rejects.toMatchObject({ code: "reauth_required" });
  });

  it("role changes by staff, even with a fresh authenticator code", async () => {
    await expect(
      setRole(staleStaff(), { userId: "00000000-0000-4000-8000-000000000003", role: "admin" }),
    ).rejects.toMatchObject({ code: "reauth_required" });
  });

  it("suspensions by staff", async () => {
    await expect(
      setSuspended(staleStaff(), {
        userId: "00000000-0000-4000-8000-000000000003",
        suspended: true,
      }),
    ).rejects.toMatchObject({ code: "reauth_required" });
  });

  it("asks for the authenticator code first when one is enrolled", async () => {
    await expect(
      changePassword(
        ctx({ hasVerifiedFactor: true, amr: [{ method: "password", timestamp: nowSeconds() }] }),
        { password: "a-new-password" },
      ),
    ).rejects.toMatchObject({ code: "mfa_required" });
  });
});

describe("staff input", () => {
  it("is hidden from non-staff whatever they send", async () => {
    await expect(listUsers(ctx(), { cursor: "junk", extra: "1" })).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("refuses unknown query keys, bad cursors and wildcard search", async () => {
    const staff = ctx({
      role: "admin",
      aal: "aal2",
      hasVerifiedFactor: true,
      amr: [{ method: "totp", timestamp: nowSeconds() }],
    });
    for (const query of [
      { extra: "1" },
      { cursor: "not-a-cursor" },
      { q: "a*" },
      { q: "x".repeat(101) },
    ])
      await expect(listUsers(staff, query)).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("avatarFile", () => {
  it.each([
    "http://evil.test/x",
    "//evil.test/storage/v1/object/sign/avatars/a/b.webp?token=x",
    "/storage/v1/object/sign/other/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.webp?token=x",
    "/storage/v1/object/sign/avatars/../../admin?token=x",
    "/auth/v1/admin/users",
  ])("refuses %s without fetching it", async (u) => {
    await expect(
      avatarFile(new Request(`http://app.test/api/account/avatar-file?u=${encodeURIComponent(u)}`)),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
