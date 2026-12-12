import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@app/shared/database.types";
import {
  hasStaffRole,
  isRecentMfa,
  isRecentSignIn,
  parseAmr,
  type AmrEntry,
  type StaffRole,
} from "@app/shared/auth-rules";
import { serverEnv } from "./env";
import { GuardError } from "./http";
import { userClient } from "./supabase";

export type AuthContext = {
  userId: string;
  token: string;
  aal: "aal1" | "aal2";
  amr: AmrEntry[];
  hasVerifiedFactor: boolean;
  factors: { id: string; status: string }[];
  supabase: SupabaseClient<Database>;
};

function claims(token: string): Record<string, unknown> {
  const part = token.split(".")[1];
  if (!part) throw new GuardError("unauthenticated");
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
}

/**
 * Validates the bearer token with the Auth server (getUser, not local JWT decoding), so a token
 * whose session was ended or whose account was deleted or banned is refused immediately.
 */
export async function authenticate(request: Request): Promise<AuthContext> {
  const token = /^Bearer ([A-Za-z0-9._-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new GuardError("unauthenticated");
  const supabase = userClient(token);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new GuardError("unauthenticated");
  // Safe to read only now: the Auth server has accepted this exact token.
  const payload = claims(token);
  return {
    userId: data.user.id,
    token,
    aal: payload["aal"] === "aal2" ? "aal2" : "aal1",
    amr: parseAmr(payload["amr"]),
    hasVerifiedFactor: (data.user.factors ?? []).some((factor) => factor.status === "verified"),
    factors: (data.user.factors ?? []).map(({ id, status }) => ({ id, status })),
    supabase,
  };
}

/**
 * Sensitive actions (deletion, sessions, email and password change, two-step changes, staff
 * writes) need a sign-in within the configured window, plus the authenticator code if enrolled.
 */
export function requireRecentSignIn(ctx: AuthContext, now = Date.now()) {
  if (ctx.hasVerifiedFactor && ctx.aal !== "aal2") throw new GuardError("mfa_required");
  if (!isRecentSignIn(ctx.amr, now, serverEnv().RECENT_SIGN_IN_MINUTES))
    throw new GuardError("reauth_required");
}

/**
 * Staff access. Roles are read from the database on each call, never trusted from the token. TOTP
 * is compulsory and must have been entered within 12 hours. Non-staff get not_found so the admin
 * surface does not reveal itself.
 */
export async function requireStaff(ctx: AuthContext, role: StaffRole, now = Date.now()) {
  const { data, error } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error) throw error;
  if (!hasStaffRole(data ? [data.role] : [], role)) throw new GuardError("not_found");
  if (!ctx.hasVerifiedFactor || ctx.aal !== "aal2" || !isRecentMfa(ctx.amr, now, 12))
    throw new GuardError("mfa_required");
}
