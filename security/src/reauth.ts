// Sensitive actions (changing email, password or second factor, deleting the
// account, revoking sessions, exporting data) need proof the person signed in
// recently, not just a long-lived session that may have been stolen.

export interface RecentSignInOptions {
  maxAgeMs: number;
  now?: Date;
  // Servers' clocks drift slightly; a sign-in time further in the future than
  // this is treated as forged or broken rather than "very recent".
  clockSkewMs?: number;
}

// The time must come from the server's own record of a full sign-in (session
// row created at password plus second factor, or the OIDC auth_time claim),
// never from a refreshed token's issued-at, which renews without a sign-in.
export function isRecentSignIn(signedInAt: Date | number | null | undefined, options: RecentSignInOptions): boolean {
  const { maxAgeMs, now = new Date(), clockSkewMs = 60_000 } = options;
  if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) throw new RangeError("maxAgeMs must be a positive number");
  if (signedInAt === null || signedInAt === undefined) return false;
  const at = typeof signedInAt === "number" ? signedInAt : signedInAt.getTime();
  if (!Number.isFinite(at)) return false;
  const age = now.getTime() - at;
  return age >= -clockSkewMs && age < maxAgeMs;
}

// OIDC and most JWT issuers put the sign-in moment in auth_time (seconds).
// iat is deliberately ignored: it changes on every refresh.
export function authTimeFromClaims(claims: Readonly<Record<string, unknown>>): Date | null {
  const value = claims["auth_time"];
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) return null;
  return new Date(value * 1000);
}

export type RecentSignInResult = { ok: true } | { ok: false; reason: "reauth_required" };

// For servers that must also prove a second factor was used in that sign-in.
export function requireRecentSignIn(
  session: { signedInAt: Date | number | null | undefined; secondFactor: boolean | null | undefined },
  options: RecentSignInOptions & { requireSecondFactor: boolean },
): RecentSignInResult {
  if (!isRecentSignIn(session.signedInAt, options)) return { ok: false, reason: "reauth_required" };
  if (options.requireSecondFactor && session.secondFactor !== true) return { ok: false, reason: "reauth_required" };
  return { ok: true };
}
