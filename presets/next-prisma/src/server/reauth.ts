import "server-only";
import { serverEnv } from "@/env/server";
import { isRecentSignIn } from "@/lib/reauth";
import { getSession } from "./guards";

// Server actions call this after their role guard; better-auth routes are
// covered by the hook in auth.ts. Both use the same rule and window.
export async function hasRecentSignIn(): Promise<boolean> {
  const session = await getSession();
  return session !== null && isRecentSignIn(new Date(session.session.createdAt), serverEnv().REAUTH_MAX_AGE_MINUTES);
}
