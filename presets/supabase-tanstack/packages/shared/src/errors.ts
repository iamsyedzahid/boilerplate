/**
 * Every failure a person can see maps to one of these codes. Screens show the neutral words; the
 * server logs the cause. Wording never reveals whether an account, role or record exists.
 */
export const ERROR_CODES = [
  "invalid",
  "unauthenticated",
  "reauth_required",
  "mfa_required",
  "forbidden",
  "not_found",
  "conflict",
  "rate_limited",
  "unavailable",
  "server_error",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  invalid: "Check the details and try again.",
  unauthenticated: "Sign in to continue.",
  reauth_required: "For your security, sign in again to confirm it's you.",
  mfa_required: "Enter the code from your authenticator app.",
  forbidden: "You can't do that.",
  not_found: "Not found.",
  conflict: "That was already done.",
  rate_limited: "Too many attempts. Wait a moment and try again.",
  unavailable: "This service is temporarily unavailable.",
  server_error: "Something went wrong. Please try again.",
};

export const ERROR_STATUS: Record<ErrorCode, number> = {
  invalid: 400,
  unauthenticated: 401,
  reauth_required: 403,
  mfa_required: 403,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  unavailable: 503,
  server_error: 500,
};

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && (ERROR_CODES as readonly string[]).includes(value);
}

/** Neutral text for a Supabase Auth error. Auth messages can confirm an account exists, so none is shown. */
export function authErrorMessage(error: {
  code?: string | undefined;
  status?: number | undefined;
}) {
  if (error.status === 429 || error.code === "over_request_rate_limit")
    return ERROR_MESSAGES.rate_limited;
  if (error.code === "weak_password") return "Choose a longer password that's harder to guess.";
  if (error.code === "mfa_verification_failed") return "That code didn't work. Try the newest one.";
  return "Those details didn't work. Check them and try again.";
}
