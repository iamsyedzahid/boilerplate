import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DELETE_CONFIRMATION, accountFormSchema } from "@app/shared/auth-rules";
import { isSvgDataUri, svgDataUri } from "@app/shared/qr";
import { requireRecentSignIn, type AuthContext } from "./auth";
import { prepareAvatar } from "./avatar";
import { GuardError, parseOrInvalid } from "./http";
import { serverEnv } from "./env";
import { rateLimit } from "./rate-limit";
import { authAsUser, serviceClient } from "./supabase";

export const AVATAR_BUCKET = "avatars";

export const deleteBody = z.strictObject({ confirm: z.literal(DELETE_CONFIRMATION) });

/**
 * Deletes the caller's account. Owned rows go by ON DELETE CASCADE; audit rows keep the event with
 * the person set to NULL; their stored files are removed first because storage has no foreign key.
 * Safe to repeat: a second call after success fails authentication.
 */
export async function deleteAccount(ctx: AuthContext) {
  requireRecentSignIn(ctx);
  await rateLimit("delete", { userId: ctx.userId });
  const storage = serviceClient().storage.from(AVATAR_BUCKET);
  const listed = await storage.list(ctx.userId, { limit: 100 });
  if (listed.error) throw listed.error;
  if (listed.data.length) {
    const removed = await storage.remove(listed.data.map((file) => `${ctx.userId}/${file.name}`));
    if (removed.error) throw removed.error;
  }
  const { error } = await serviceClient().auth.admin.deleteUser(ctx.userId);
  if (error) throw error;
  return { deleted: true };
}

export const sessionsBody = z.strictObject({ scope: z.enum(["others", "global"]) });

/** Ends the caller's other sessions, or all of them. Their tokens stop working at once. */
export async function endSessions(ctx: AuthContext, body: z.infer<typeof sessionsBody>) {
  requireRecentSignIn(ctx);
  await rateLimit("sessions", { userId: ctx.userId });
  const { error } = await serviceClient().auth.admin.signOut(ctx.token, body.scope);
  if (error) throw error;
  return { ended: body.scope };
}

export const emailBody = z.strictObject({ email: accountFormSchema.shape.email });

/** Starts an email change; Auth sends the confirmation links, so nothing changes until they are used. */
export async function changeEmail(ctx: AuthContext, body: z.infer<typeof emailBody>) {
  requireRecentSignIn(ctx);
  await rateLimit("email", { userId: ctx.userId });
  await authAsUser(ctx.token, "PUT", "/user", { email: body.email });
  return { pending: true };
}

export const passwordBody = z.strictObject({ password: accountFormSchema.shape.password });

/** Sets a new password. Also the last step of a reset, whose recovery sign-in counts as recent. */
export async function changePassword(ctx: AuthContext, body: z.infer<typeof passwordBody>) {
  requireRecentSignIn(ctx);
  await rateLimit("password", { userId: ctx.userId });
  await authAsUser(ctx.token, "PUT", "/user", { password: body.password });
  return { changed: true };
}

export const mfaBody = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("enroll") }),
  z.strictObject({ action: z.literal("unenroll"), factorId: z.uuid() }),
]);

const enrolled = z.object({
  id: z.uuid(),
  totp: z.object({ qr_code: z.string(), secret: z.string().max(256) }),
});

/**
 * Adds or removes an authenticator. Both need a recent sign-in, so a stolen session cannot lock
 * the owner out or switch off their second step. Verifying the new factor stays in the browser,
 * because it only proves the person holds the app.
 */
export async function changeTwoStep(ctx: AuthContext, body: z.infer<typeof mfaBody>) {
  requireRecentSignIn(ctx);
  await rateLimit("mfa", { userId: ctx.userId });
  if (body.action === "unenroll") {
    if (!ctx.factors.some((factor) => factor.id === body.factorId))
      throw new GuardError("not_found");
    await authAsUser(ctx.token, "DELETE", `/factors/${body.factorId}`);
    return { removed: true };
  }
  // An abandoned earlier attempt leaves an unverified factor that would block a new one.
  for (const stale of ctx.factors.filter((factor) => factor.status === "unverified"))
    await authAsUser(ctx.token, "DELETE", `/factors/${stale.id}`);
  const factor = parseOrInvalid(
    enrolled,
    await authAsUser(ctx.token, "POST", "/factors", { factor_type: "totp" }),
  );
  // Auth returns raw SVG markup; the browser only ever gets it as an image URI.
  const qr = svgDataUri(factor.totp.qr_code);
  if (!isSvgDataUri(qr)) throw new Error("Auth returned an oversized QR code");
  return { factorId: factor.id, qr, secret: factor.totp.secret };
}

/**
 * Stores a new profile photo. Only the server writes this bucket: the bytes are checked and
 * re-encoded first, the object name is random, and the old photo is removed after the switch.
 */
export async function setAvatar(ctx: AuthContext, request: Request) {
  await rateLimit("avatar", { userId: ctx.userId });
  const image = await prepareAvatar(request);
  const path = `${ctx.userId}/${randomUUID()}.webp`;
  const service = serviceClient();
  const previous = await service
    .from("profiles")
    .select("avatar_path")
    .eq("id", ctx.userId)
    .single();
  if (previous.error) throw previous.error;
  const uploaded = await service.storage
    .from(AVATAR_BUCKET)
    .upload(path, image, { contentType: "image/webp", upsert: false });
  if (uploaded.error) throw uploaded.error;
  const updated = await service.from("profiles").update({ avatar_path: path }).eq("id", ctx.userId);
  if (updated.error) throw updated.error;
  if (previous.data.avatar_path) {
    const removed = await service.storage.from(AVATAR_BUCKET).remove([previous.data.avatar_path]);
    if (removed.error) throw removed.error;
  }
  return { updated: true };
}

/**
 * A short-lived signed URL for the caller's own photo, created with their token so the storage
 * read policy decides. The browser gets it wrapped in /api/account/avatar-file, which adds the
 * headers Storage does not send.
 */
export async function avatarUrl(ctx: AuthContext) {
  const profile = await ctx.supabase
    .from("profiles")
    .select("avatar_path")
    .eq("id", ctx.userId)
    .single();
  if (profile.error) throw profile.error;
  if (!profile.data.avatar_path) return { url: null };
  const signed = await ctx.supabase.storage
    .from(AVATAR_BUCKET)
    .createSignedUrl(profile.data.avatar_path, 300);
  if (signed.error) throw signed.error;
  const { pathname, search } = new URL(signed.data.signedUrl);
  const signedPath = pathname + search;
  return { url: `/api/account/avatar-file?u=${encodeURIComponent(signedPath)}` };
}

// Only a signed avatar URL on the configured Storage host can be fetched, so this never becomes a
// way to make the server request arbitrary URLs.
const SIGNED_AVATAR =
  /^\/storage\/v1\/object\/sign\/avatars\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp\?token=[A-Za-z0-9._-]{1,2048}$/;

/**
 * Streams a signed photo with headers that stop it ever being treated as a page: fixed image type,
 * nosniff, attachment disposition (an <img> still shows it) and a sandboxing CSP. The signed token
 * is the permission, as with any signed URL.
 */
export async function avatarFile(request: Request) {
  const signedPath = new URL(request.url).searchParams.get("u") ?? "";
  if (!SIGNED_AVATAR.test(signedPath)) throw new GuardError("not_found");
  const upstream = await fetch(`${serverEnv().SUPABASE_URL}${signedPath}`);
  if (upstream.status === 400 || upstream.status === 404) throw new GuardError("not_found");
  if (!upstream.ok || !upstream.body)
    throw new Error(`avatar fetch failed with ${upstream.status}`);
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "image/webp",
      "Content-Disposition": 'attachment; filename="avatar.webp"',
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, max-age=300",
    },
  });
}
