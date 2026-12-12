import { z } from "zod";

export const ROLES = ["user", "moderator", "admin"] as const;
export type Role = (typeof ROLES)[number];
export const STAFF_ROLES = ["moderator", "admin"] as const satisfies readonly Role[];
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Admins hold every staff power, so a check for "moderator" also passes for an admin. */
export function hasStaffRole(held: readonly string[], needed: StaffRole) {
  return held.includes("admin") || held.includes(needed);
}

/** One entry of the JWT `amr` claim: how and when (epoch seconds) the session was authenticated. */
export type AmrEntry = { method: string; timestamp: number };

export function parseAmr(value: unknown): AmrEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is AmrEntry =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as AmrEntry).method === "string" &&
      typeof (entry as AmrEntry).timestamp === "number",
  );
}

// A refreshed token keeps the original sign-in timestamp, so this measures time since the person
// last proved who they are, not since the token was issued.
const SIGN_IN_METHODS = new Set(["password", "otp", "magiclink", "recovery", "oauth"]);

export function isRecentSignIn(amr: readonly AmrEntry[], nowMs: number, minutes: number) {
  const newest = Math.max(
    0,
    ...amr.filter((entry) => SIGN_IN_METHODS.has(entry.method)).map((entry) => entry.timestamp),
  );
  return newest > 0 && nowMs - newest * 1000 <= minutes * 60_000;
}

export function isRecentMfa(amr: readonly AmrEntry[], nowMs: number, hours: number) {
  const newest = Math.max(
    0,
    ...amr.filter((entry) => entry.method === "totp").map((e) => e.timestamp),
  );
  return newest > 0 && nowMs - newest * 1000 <= hours * 3_600_000;
}

export const PASSWORD_MIN = 8;

export const accountFormSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  password: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`).max(72),
});
export type AccountFormValues = z.infer<typeof accountFormSchema>;

export const emailOnlySchema = accountFormSchema.pick({ email: true });
export const newPasswordSchema = accountFormSchema.pick({ password: true });

export const totpCodeSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code.");

export const displayNameSchema = z.string().trim().min(1, "Enter a name.").max(60);

export const DELETE_CONFIRMATION = "DELETE";
