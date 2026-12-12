import { authenticate } from "./auth";
import { GuardError } from "./http";
import { serviceClient } from "./supabase";

/** Hits allowed per window for each guarded action. Generous for people, tight for scripts. */
export const RATE_LIMITS = {
  avatar: { limit: 10, windowSeconds: 3600 },
  email: { limit: 5, windowSeconds: 3600 },
  password: { limit: 5, windowSeconds: 3600 },
  delete: { limit: 5, windowSeconds: 3600 },
  sessions: { limit: 10, windowSeconds: 3600 },
  mfa: { limit: 10, windowSeconds: 3600 },
  "admin-write": { limit: 120, windowSeconds: 600 },
} as const;
export type RateLimitedAction = keyof typeof RATE_LIMITS;

// Before sign-in is known, requests are counted per address with a looser limit, so a token flood
// is cut off before each request costs an Auth call.
const ANONYMOUS_FACTOR = 5;

/**
 * The client address. The first X-Forwarded-For entry is trusted because production runs behind
 * a proxy that sets it; without one, a caller could choose their own key, so only the per-user
 * limit is relied on for authenticated actions.
 */
export function clientAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded && forwarded.length <= 64 ? forwarded : "unknown";
}

export function rateLimitKey(action: RateLimitedAction, who: { userId: string } | { ip: string }) {
  return "userId" in who ? `${action}:user:${who.userId}` : `${action}:ip:${who.ip}`;
}

/** Counts one hit and refuses with rate_limited (429, neutral words) once over the limit. */
export async function rateLimit(
  action: RateLimitedAction,
  who: { userId: string } | { ip: string },
) {
  const rule = RATE_LIMITS[action];
  const limit = "userId" in who ? rule.limit : rule.limit * ANONYMOUS_FACTOR;
  const { data, error } = await serviceClient().rpc("rate_limit_hit", {
    _key: rateLimitKey(action, who),
    _limit: limit,
    _window_seconds: rule.windowSeconds,
  });
  if (error) throw error;
  if (!data) throw new GuardError("rate_limited");
}

/** For mutation routes: counts the request per address first, then authenticates it. */
export async function authenticateLimited(action: RateLimitedAction, request: Request) {
  await rateLimit(action, { ip: clientAddress(request) });
  return authenticate(request);
}
