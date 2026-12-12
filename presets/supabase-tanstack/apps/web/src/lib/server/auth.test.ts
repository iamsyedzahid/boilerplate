import { beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "./auth";
import { requireRecentSignIn } from "./auth";
import { errorResponse, GuardError } from "./http";

const now = Date.UTC(2026, 0, 1);
const ctx = (over: Partial<AuthContext>) =>
  ({
    amr: [{ method: "password", timestamp: now / 1000 - 60 }],
    aal: "aal1",
    hasVerifiedFactor: false,
    ...over,
  }) as AuthContext;

beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "http://127.0.0.1:54321",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_0123456789abcdef",
    SUPABASE_SECRET_KEY: "sb_secret_0123456789abcdefghij",
    RECENT_SIGN_IN_MINUTES: "10",
  });
});

describe("requireRecentSignIn", () => {
  it("passes a fresh password sign-in", () => {
    expect(() => requireRecentSignIn(ctx({}), now)).not.toThrow();
  });
  it("asks for the password again when the sign-in is old", () => {
    expect(() =>
      requireRecentSignIn(
        ctx({ amr: [{ method: "password", timestamp: now / 1000 - 3600 }] }),
        now,
      ),
    ).toThrow(expect.objectContaining({ code: "reauth_required" }));
  });
  it("asks for the authenticator code first when one is enrolled", () => {
    expect(() => requireRecentSignIn(ctx({ hasVerifiedFactor: true }), now)).toThrow(
      expect.objectContaining({ code: "mfa_required" }),
    );
  });
});

describe("errorResponse", () => {
  it("returns the code and neutral words, never the cause", async () => {
    const response = errorResponse(new GuardError("forbidden"));
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ error: "forbidden", message: "You can't do that." });
  });
  it("hides unexpected errors", async () => {
    const original = console.error;
    console.error = () => undefined;
    const response = errorResponse(new Error("relation secret_table does not exist"));
    console.error = original;
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("secret_table");
  });
});
