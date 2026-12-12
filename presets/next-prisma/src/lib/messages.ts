// The only wording users see for failures. Causes stay in the server log, so
// responses never reveal whether an account exists or why a check failed.
export const userMessages = {
  generic: "Something went wrong. Please try again.",
  invalidCredentials: "That email and password do not match.",
  invalidCode: "That code is not valid. Check your authenticator app and try again.",
  emailNotVerified: "Please verify your email first. We have sent you a new link.",
  suspended: "This account cannot sign in. Contact support if you think this is a mistake.",
  rateLimited: "Too many attempts. Please wait a minute and try again.",
  weakPassword: "Use at least 12 characters for your password.",
  emailTaken: "An account with that email may already exist. Try signing in instead.",
  invalidLink: "This link is invalid or has expired. Request a new one.",
  invalidInput: "Please check the form and try again.",
  cannotTargetSelf: "You cannot change your own role or suspend yourself.",
  notFound: "That user no longer exists.",
  reauthRequired: "For your security, sign in again to continue.",
  invalidImage: "Choose a PNG, JPEG or WebP image of up to 2 MB.",
} as const;

export type UserMessage = (typeof userMessages)[keyof typeof userMessages];

// Maps better-auth error codes (and HTTP 429) to the neutral wording above.
export function authErrorMessage(error: { code?: string; status?: number } | null | undefined): UserMessage {
  if (!error) return userMessages.generic;
  if (error.status === 429) return userMessages.rateLimited;
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_PASSWORD":
      return userMessages.invalidCredentials;
    case "INVALID_CODE":
    case "INVALID_TWO_FACTOR_COOKIE":
      return userMessages.invalidCode;
    case "EMAIL_NOT_VERIFIED":
      return userMessages.emailNotVerified;
    case "ACCOUNT_SUSPENDED":
      return userMessages.suspended;
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
      return userMessages.weakPassword;
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return userMessages.emailTaken;
    case "REAUTH_REQUIRED":
    case "SESSION_NOT_FRESH":
      return userMessages.reauthRequired;
    case "INVALID_TOKEN":
      return userMessages.invalidLink;
    default:
      return userMessages.generic;
  }
}
