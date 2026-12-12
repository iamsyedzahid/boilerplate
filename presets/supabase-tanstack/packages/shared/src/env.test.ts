import { describe, expect, it } from "vitest";
import { readPublicEnv } from "./env";
import { readServerEnv } from "./server-env";

const KEY = "sb_publishable_0123456789abcdef";

describe("readPublicEnv", () => {
  it("reads prefixed public values", () => {
    const env = readPublicEnv(
      { VITE_URL: "http://127.0.0.1:54321", VITE_KEY: KEY },
      { supabaseUrl: "VITE_URL", supabasePublishableKey: "VITE_KEY" },
    );
    expect(env).toEqual({ supabaseUrl: "http://127.0.0.1:54321", supabasePublishableKey: KEY });
  });

  it("refuses a name without a public prefix", () => {
    expect(() =>
      readPublicEnv(
        { SUPABASE_SECRET_KEY: KEY, VITE_URL: "http://x.test" },
        { supabaseUrl: "VITE_URL", supabasePublishableKey: "SUPABASE_SECRET_KEY" },
      ),
    ).toThrow(/not a public variable/);
  });

  it("names missing values", () => {
    expect(() =>
      readPublicEnv(
        {},
        { supabaseUrl: "EXPO_PUBLIC_URL", supabasePublishableKey: "EXPO_PUBLIC_KEY" },
      ),
    ).toThrow(/EXPO_PUBLIC_URL/);
  });
});

describe("readServerEnv", () => {
  it("defaults the recent sign-in window", () => {
    const env = readServerEnv({
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_PUBLISHABLE_KEY: KEY,
      SUPABASE_SECRET_KEY: KEY,
    });
    expect(env.RECENT_SIGN_IN_MINUTES).toBe(10);
  });

  it("lists invalid names without echoing values", () => {
    expect(() => readServerEnv({ SUPABASE_SECRET_KEY: "short" })).toThrow(
      /SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY/,
    );
  });
});
