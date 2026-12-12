import { z } from "zod";
import { key, url } from "./env";

// Kept apart from env.ts so client bundles, which import the public reader, never contain even the
// names of server secrets.
export const serverEnvSchema = z.object({
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: key,
  SUPABASE_SECRET_KEY: key,
  RECENT_SIGN_IN_MINUTES: z.coerce.number().int().min(0).max(1440).default(10),
});
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function readServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const parsed = serverEnvSchema.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Missing or invalid server env: ${names}. See .env.example.`);
  }
  return parsed.data;
}
