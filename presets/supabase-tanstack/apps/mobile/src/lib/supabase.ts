import { AppState, Platform } from "react-native";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@app/shared/database.types";
import { readPublicEnv } from "@app/shared/env";
import { secureStorage } from "./secure-storage";

// Expo inlines EXPO_PUBLIC_* only when each is written out in full, so they are listed explicitly.
const env = readPublicEnv(
  {
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  },
  {
    supabaseUrl: "EXPO_PUBLIC_SUPABASE_URL",
    supabasePublishableKey: "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  },
);

export const supabase = createClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
  auth: {
    // Keychain (iOS) / Keystore-encrypted storage (Android): the refresh token never sits in plain
    // app storage.
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Refresh tokens only in the foreground, as Supabase recommends for mobile.
if (Platform.OS !== "web")
  AppState.addEventListener("change", (state) => {
    if (state === "active") void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
