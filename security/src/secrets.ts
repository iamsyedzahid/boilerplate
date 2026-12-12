import type { z } from "zod";

// Bundlers inline variables with these prefixes into browser code, where
// anyone can read them.
export const publicPrefixes = ["NEXT_PUBLIC_", "VITE_", "EXPO_PUBLIC_", "PUBLIC_"] as const;

const secretLooking = /SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|CREDENTIAL|SERVICE_ROLE|API_?KEY|ACCESS_KEY|SIGNING|WEBHOOK|DATABASE_URL|DB_URL|DSN|SMTP_URL|COOKIE_KEY|ENCRYPTION|SALT|PEPPER/i;

export function isPublicName(name: string): boolean {
  return publicPrefixes.some((prefix) => name.startsWith(prefix));
}

export function looksSecret(name: string): boolean {
  return secretLooking.test(name);
}

export interface PublicNameOptions {
  // Names that look secret but are public by design, such as a browser maps
  // key restricted by referrer. Each entry is a reviewed decision.
  allowPublic?: readonly string[];
}

export function publicSecretNames(names: Iterable<string>, options: PublicNameOptions = {}): string[] {
  const allowed = new Set(options.allowPublic ?? []);
  return [...names].filter((name) => isPublicName(name) && looksSecret(name) && !allowed.has(name));
}

export class EnvError extends Error {
  override name = "EnvError";
}

// Fails at startup, before any request, if a secret would ship to browsers or
// a variable is missing. Messages name variables only, never their values,
// because startup errors end up in shared logs.
export function parseEnv<T extends z.ZodObject>(
  schema: T,
  source: Readonly<Record<string, string | undefined>>,
  options: PublicNameOptions = {},
): z.infer<T> {
  const exposed = publicSecretNames(Object.keys(schema.shape), options);
  if (exposed.length) throw new EnvError(`Secret-looking names have a public prefix: ${exposed.join(", ")}`);
  const result = schema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".") || "(root)"))];
    throw new EnvError(`Invalid or missing environment variables: ${names.join(", ")}`);
  }
  return result.data;
}
