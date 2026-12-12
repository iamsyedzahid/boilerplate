import { z } from "zod";
import { DELETE_CONFIRMATION } from "@app/shared/auth-rules";
import { requireRecentSignIn, type AuthContext } from "./auth";
import { GuardError } from "./http";
import { serviceClient } from "./supabase";

const deleteBody = z.object({ confirm: z.literal(DELETE_CONFIRMATION) });

/**
 * Deletes the caller's account. Owned rows go by ON DELETE CASCADE; audit rows keep the event with
 * the person set to NULL. Safe to repeat: a second call after success fails authentication.
 */
export async function deleteAccount(ctx: AuthContext, body: unknown) {
  if (!deleteBody.safeParse(body).success) throw new GuardError("invalid");
  requireRecentSignIn(ctx);
  const { error } = await serviceClient().auth.admin.deleteUser(ctx.userId);
  if (error) throw error;
  return { deleted: true };
}

const signOutBody = z.object({ scope: z.enum(["others", "global"]) });

/** Ends the caller's other sessions, or all of them. Their tokens stop working at once. */
export async function endSessions(ctx: AuthContext, body: unknown) {
  const parsed = signOutBody.safeParse(body);
  if (!parsed.success) throw new GuardError("invalid");
  requireRecentSignIn(ctx);
  const { error } = await serviceClient().auth.admin.signOut(ctx.token, parsed.data.scope);
  if (error) throw error;
  return { ended: parsed.data.scope };
}
