import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@app/shared/database.types";
import { publicEnv } from "./env";

const inBrowser = typeof window !== "undefined";

/**
 * Browser client: every read and write carries the person's token, so RLS decides what it may do.
 * The session lives in first-party cookies (SameSite=Lax, Secure) rather than localStorage, so it
 * is never sent to another site and a cross-site page cannot ride it. They are written by this
 * script, so they cannot be httpOnly; the CSP is what keeps foreign script off the page.
 */
export const supabase = createBrowserClient<Database>(
  publicEnv.supabaseUrl,
  publicEnv.supabasePublishableKey,
  {
    cookieOptions: { path: "/", sameSite: "lax", secure: true },
    auth: { persistSession: inBrowser, autoRefreshToken: inBrowser },
    isSingleton: inBrowser,
  },
);
