"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { userMessages } from "@/lib/messages";
import { db } from "@/server/db";
import { requireUser } from "@/server/guards";
import { logServerError } from "@/server/log";

// Revoking by id on the server keeps session tokens out of the page, so a
// script running in the browser cannot read another device's token.
export async function revokeSessionAction(sessionId: string): Promise<{ error: string | null }> {
  const user = await requireUser();
  const id = z.string().min(1).safeParse(sessionId);
  if (!id.success) return { error: userMessages.invalidInput };
  try {
    // Scoped by user id, and deleteMany makes a repeated revoke a no-op.
    await db.session.deleteMany({ where: { id: id.data, userId: user.id } });
  } catch (error) {
    logServerError("account.revoke-session", error, { userId: user.id });
    return { error: userMessages.generic };
  }
  revalidatePath("/account");
  return { error: null };
}
