import { safeRedirectPath } from "./safe-redirect";

// better-auth endpoints that change credentials, second factors or sessions.
// A recent sign-in is required for each, checked in the auth server hook.
export const sensitiveAuthPaths: ReadonlySet<string> = new Set([
  "/change-email",
  "/change-password",
  "/delete-user",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/generate-backup-codes",
  "/two-factor/get-totp-uri",
]);

// A session counts as a recent sign-in only while it is young. Sessions are
// minted only by password sign-in plus the second factor when it is on (email
// verification does not sign in), and better-auth keeps createdAt when it
// rotates a session, so a fresh createdAt proves a recent full sign-in.
export function isRecentSignIn(sessionCreatedAt: Date, maxAgeMinutes: number, now: Date = new Date()): boolean {
  const age = now.getTime() - sessionCreatedAt.getTime();
  return age >= 0 && age < maxAgeMinutes * 60_000;
}

export function reauthPath(next: string): string {
  return `/reauth?${new URLSearchParams({ next: safeRedirectPath(next) })}`;
}
