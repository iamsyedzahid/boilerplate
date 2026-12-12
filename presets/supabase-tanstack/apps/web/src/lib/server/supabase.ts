import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@app/shared/database.types";
import { serverEnv } from "./env";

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
