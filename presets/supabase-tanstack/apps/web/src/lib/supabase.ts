import { createClient } from "@supabase/supabase-js";
import type { Database } from "@app/shared/database.types";
import { publicEnv } from "./env";

/** Browser client: every read and write carries the person's token, so RLS decides what it may do. */
export const supabase = createClient<Database>(
  publicEnv.supabaseUrl,
  publicEnv.supabasePublishableKey,
  {
    auth: {
      persistSession: typeof window !== "undefined",
      autoRefreshToken: typeof window !== "undefined",
    },
  },
);
