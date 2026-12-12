"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseForm } from "@/lib/input";
import { userMessages } from "@/lib/messages";
import { changeRole, setSuspended, type AdminActionResult } from "@/server/admin";
import { requireAdmin } from "@/server/guards";
import { logServerError } from "@/server/log";
import { hasRecentSignIn } from "@/server/reauth";

export interface ActionState {
  error: string | null;
}

const base = {
  userId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/),
  idempotencyKey: z.uuid(),
};

// Strict: an unexpected field means the request did not come from our form.
const roleInput = z.strictObject({ ...base, role: z.enum(["user", "admin"]) });
const suspendInput = z.strictObject({ ...base, suspended: z.enum(["true", "false"]).transform((v) => v === "true") });

function toState(result: AdminActionResult): ActionState {
  if (result.ok) {
    revalidatePath("/admin", "layout");
    return { error: null };
  }
  return { error: result.reason === "self" ? userMessages.cannotTargetSelf : userMessages.notFound };
}

export async function changeRoleAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const input = parseForm(roleInput, form);
  if (!input) return { error: userMessages.invalidInput };
  if (!(await hasRecentSignIn())) return { error: userMessages.reauthRequired };
  try {
    return toState(await changeRole({ actorId: admin.id, targetUserId: input.userId, role: input.role, idempotencyKey: input.idempotencyKey }));
  } catch (error) {
    logServerError("admin.change-role", error, { actorId: admin.id, targetUserId: input.userId });
    return { error: userMessages.generic };
  }
}

export async function setSuspendedAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const input = parseForm(suspendInput, form);
  if (!input) return { error: userMessages.invalidInput };
  if (!(await hasRecentSignIn())) return { error: userMessages.reauthRequired };
  try {
    return toState(
      await setSuspended({ actorId: admin.id, targetUserId: input.userId, suspended: input.suspended, idempotencyKey: input.idempotencyKey }),
    );
  } catch (error) {
    logServerError("admin.set-suspended", error, { actorId: admin.id, targetUserId: input.userId });
    return { error: userMessages.generic };
  }
}
