import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@app/shared/database.types";
import { serverEnv } from "./env";
import { GuardError } from "./http";

let service: SupabaseClient<Database> | undefined;

/** Secret-key client: bypasses RLS. Use only after a guard in ./auth has passed. */
export function serviceClient() {
  const env = serverEnv();
  service ??= createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return service;
}

/** Client bound to the caller's token, so RLS applies to everything it does. */
export function userClient(token: string) {
  const env = serverEnv();
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/**
 * Calls an Auth endpoint as the caller (their token), for the self-service account changes that
 * supabase-js only offers to a client holding the full session. Auth's own checks still apply.
 */
export async function authAsUser(
  token: string,
  method: "POST" | "PUT" | "DELETE",
  path: `/${string}`,
  body?: Record<string, unknown>,
): Promise<unknown> {
  const env = serverEnv();
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1${path}`, {
    method,
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (response.status === 429) throw new GuardError("rate_limited");
  // Auth's 4xx wording can confirm that an address is taken, so only the neutral code leaves.
  if (response.status >= 400 && response.status < 500) {
    console.error("auth request refused", response.status, payload);
    throw new GuardError("invalid");
  }
  if (!response.ok) throw new Error(`auth ${method} ${path} failed with ${response.status}`);
  return payload;
}
