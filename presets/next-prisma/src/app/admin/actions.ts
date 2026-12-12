"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { userMessages } from "@/lib/messages";
import { changeRole, setSuspended, type AdminActionResult } from "@/server/admin";
import { requireAdmin } from "@/server/guards";
import { logServerError } from "@/server/log";

export interface ActionState {
  error: string | null;
}

const base = {
  userId: z.string().min(1),
  idempotencyKey: z.uuid(),
};

const roleInput = z.object({ ...base, role: z.enum(["user", "admin"]) });
const suspendInput = z.object({ ...base, suspended: z.enum(["true", "false"]).transform((v) => v === "true") });

function toState(result: AdminActionResult): ActionState {
  if (result.ok) {
    revalidatePath("/admin", "layout");
    return { error: null };
  }
  return { error: result.reason === "self" ? userMessages.cannotTargetSelf : userMessages.notFound };
}

export async function changeRoleAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const input = roleInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: userMessages.invalidInput };
  try {
    return toState(await changeRole({ actorId: admin.id, targetUserId: input.data.userId, role: input.data.role, idempotencyKey: input.data.idempotencyKey }));
  } catch (error) {
    logServerError("admin.change-role", error, { actorId: admin.id, targetUserId: input.data.userId });
    return { error: userMessages.generic };
  }
}

export async function setSuspendedAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const input = suspendInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: userMessages.invalidInput };
  try {
    return toState(
      await setSuspended({ actorId: admin.id, targetUserId: input.data.userId, suspended: input.data.suspended, idempotencyKey: input.data.idempotencyKey }),
    );
  } catch (error) {
    logServerError("admin.set-suspended", error, { actorId: admin.id, targetUserId: input.data.userId });
    return { error: userMessages.generic };
  }
}
