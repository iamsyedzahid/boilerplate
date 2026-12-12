"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseForm } from "@/lib/input";
import { userMessages } from "@/lib/messages";
import { db } from "@/server/db";
import { requireUser } from "@/server/guards";
import { logServerError } from "@/server/log";
import { hasRecentSignIn } from "@/server/reauth";
import { deleteAvatar, inspectUpload, reencodeAvatar, writeAvatar } from "@/server/uploads";

export interface ActionState {
  error: string | null;
}

const sessionIdInput = z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/);

// Revoking by id on the server keeps session tokens out of the page, so a
// script running in the browser cannot read another device's token.
export async function revokeSessionAction(sessionId: string): Promise<ActionState> {
  const user = await requireUser();
  const id = sessionIdInput.safeParse(sessionId);
  if (!id.success) return { error: userMessages.invalidInput };
  if (!(await hasRecentSignIn())) return { error: userMessages.reauthRequired };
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

const avatarInput = z.strictObject({ avatar: z.instanceof(File) });

export async function uploadAvatarAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const input = parseForm(avatarInput, form);
  if (!input) return { error: userMessages.invalidInput };
  const bytes = new Uint8Array(await input.avatar.arrayBuffer());
  const check = inspectUpload({ name: input.avatar.name, bytes });
  if (!check.ok) return { error: userMessages.invalidImage };

  let image: Buffer;
  try {
    image = await reencodeAvatar(bytes);
  } catch (error) {
    // The signature looked right but the image does not decode: bad input, logged for abuse review.
    logServerError("account.avatar-decode", error, { userId: user.id });
    return { error: userMessages.invalidImage };
  }

  try {
    const previous = await db.user.findUnique({ where: { id: user.id }, select: { avatarKey: true } });
    const key = await writeAvatar(image);
    await db.user.update({ where: { id: user.id }, data: { avatarKey: key } });
    // Removed only after the new key is saved, so a failure never leaves the user without a file.
    if (previous?.avatarKey) await deleteAvatar(previous.avatarKey);
  } catch (error) {
    logServerError("account.upload-avatar", error, { userId: user.id });
    return { error: userMessages.generic };
  }
  revalidatePath("/account");
  return { error: null };
}
