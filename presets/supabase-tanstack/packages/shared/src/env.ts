import { z } from "zod";

export const url = z.url();
export const key = z.string().min(20);

/** Values a browser or phone may read. Each one ships inside the bundle, so it must be publishable. */
export const publicEnvSchema = z.object({
  supabaseUrl: url,
  supabasePublishableKey: key,
});
export type PublicEnv = z.infer<typeof publicEnvSchema>;

const PUBLIC_PREFIXES = ["VITE_", "EXPO_PUBLIC_"] as const;

/**
 * Reads the public config from a client bundle's env object. Refuses any name without a public
 * prefix, so a server secret cannot be wired into client code by a typo in a call site.
 */
export function readPublicEnv(
  source: Record<string, string | undefined>,
  names: { supabaseUrl: string; supabasePublishableKey: string },
): PublicEnv {
  for (const name of Object.values(names))
    if (!PUBLIC_PREFIXES.some((prefix) => name.startsWith(prefix)))
      throw new Error(
        `${name} is not a public variable; client code may only read VITE_* or EXPO_PUBLIC_*.`,
      );
  const parsed = publicEnvSchema.safeParse({
    supabaseUrl: source[names.supabaseUrl],
    supabasePublishableKey: source[names.supabasePublishableKey],
  });
  if (!parsed.success)
    throw new Error(`Missing or invalid ${Object.values(names).join(", ")}. See .env.example.`);
  return parsed.data;
}
