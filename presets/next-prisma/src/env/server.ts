import "server-only";
import { z } from "zod";

const serverSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.url(),
    APP_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    SMTP_URL: z.preprocess((value) => (value === "" ? undefined : value), z.url().optional()),
    MAIL_FROM: z.string().min(3),
  })
  .refine((env) => env.NODE_ENV !== "production" || env.SMTP_URL, {
    message: "SMTP_URL is required in production so verification and reset emails are delivered",
    path: ["SMTP_URL"],
  });

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | undefined;

// Parsed on first use, not at import, so `next build` can compile route modules
// without runtime secrets; a missing variable still fails the first request loudly.
export function serverEnv(): ServerEnv {
  cached ??= serverSchema.parse(process.env);
  return cached;
}
