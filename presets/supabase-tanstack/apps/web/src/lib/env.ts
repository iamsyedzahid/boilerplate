import { readPublicEnv } from "@app/shared/env";

export const publicEnv = readPublicEnv(import.meta.env, {
  supabaseUrl: "VITE_SUPABASE_URL",
  supabasePublishableKey: "VITE_SUPABASE_PUBLISHABLE_KEY",
});
