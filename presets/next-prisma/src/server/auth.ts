import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { clientEnv } from "@/env/client";
import { serverEnv } from "@/env/server";
import { isRecentSignIn, sensitiveAuthPaths } from "@/lib/reauth";
import { db } from "./db";
import { actionEmail } from "./email-templates";
import { logServerError } from "./log";
import { sendMail } from "./mail";

// Mail is sent without awaiting so response time does not reveal whether an
// address has an account; delivery failures are still logged.
function sendInBackground(scope: string, mail: Parameters<typeof sendMail>[0]): void {
  sendMail(mail).catch((error: unknown) => logServerError(scope, error));
}

function createAuth() {
  const env = serverEnv();
  const appOrigin = new URL(env.APP_URL).origin;
  // Secure cookies need https; on plain-http development they would never be sent back.
  const https = appOrigin.startsWith("https://");
  return betterAuth({
    appName: clientEnv.NEXT_PUBLIC_APP_NAME,
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    // Requests and callback URLs from any other origin are refused by better-auth.
    trustedOrigins: [appOrigin],
    database: prismaAdapter(db, { provider: "postgresql" }),
    user: {
      additionalFields: {
        // input: false stops clients setting these through sign-up or update-user.
        role: { type: "string", input: false, defaultValue: "user" },
        suspended: { type: "boolean", input: false, defaultValue: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 12,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        sendInBackground("auth.reset-email", {
          to: user.email,
          ...actionEmail({
            subject: "Reset your password",
            recipientName: user.name,
            intro: "Open this link to choose a new password. It expires in one hour.",
            actionLabel: "Choose a new password",
            url,
          }),
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      // A verification link alone must not sign anyone in: it would skip the
      // password and the second factor that make a session a recent sign-in.
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => {
        sendInBackground("auth.verification-email", {
          to: user.email,
          ...actionEmail({
            subject: "Verify your email",
            recipientName: user.name,
            intro: "Open this link to verify your email address.",
            actionLabel: "Verify email",
            url,
          }),
        });
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      // better-auth's own fresh-session checks use the same window as ours.
      freshAge: env.REAUTH_MAX_AGE_MINUTES * 60,
    },
    // Database storage keeps limits shared across instances and restarts.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/request-password-reset": { window: 300, max: 3 },
        "/reset-password": { window: 300, max: 5 },
        "/send-verification-email": { window: 300, max: 3 },
        "/two-factor/verify-totp": { window: 60, max: 5 },
        "/two-factor/verify-backup-code": { window: 60, max: 5 },
      },
    },
    databaseHooks: {
      session: {
        create: {
          // Suspension is enforced here so no sign-in path (password, 2FA,
          // email verification) can mint a session for a suspended account.
          before: async (session) => {
            const user = await db.user.findUnique({ where: { id: session.userId }, select: { suspended: true } });
            if (!user || user.suspended) throw new APIError("FORBIDDEN", { code: "ACCOUNT_SUSPENDED", message: "Account suspended" });
          },
        },
      },
    },
    hooks: {
      // Enforced here, at the route, so a direct API call cannot skip the check
      // the account screens make.
      before: createAuthMiddleware(async (ctx) => {
        if (!sensitiveAuthPaths.has(ctx.path)) return;
        const session = await getSessionFromCtx(ctx);
        // Signed-out calls fall through to the endpoint, which answers 401.
        if (!session) return;
        if (!isRecentSignIn(new Date(session.session.createdAt), env.REAUTH_MAX_AGE_MINUTES)) {
          throw new APIError("FORBIDDEN", { code: "REAUTH_REQUIRED", message: "Recent sign-in required" });
        }
      }),
    },
    advanced: {
      // Prisma generates cuid ids so every table follows one id format.
      database: { generateId: false },
      // The __Host- prefix makes browsers refuse the cookie unless it is Secure,
      // host-only and Path=/, so a sibling subdomain cannot plant or overwrite it.
      // better-auth's own __Secure- prefix is turned off to avoid stacking prefixes.
      useSecureCookies: false,
      cookiePrefix: https ? "__Host-starter" : "starter",
      defaultCookieAttributes: { httpOnly: true, secure: https, sameSite: "lax", path: "/" },
    },
    plugins: [twoFactor({ issuer: clientEnv.NEXT_PUBLIC_APP_NAME }), nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

// Built on first request so `next build` does not need runtime secrets.
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}
