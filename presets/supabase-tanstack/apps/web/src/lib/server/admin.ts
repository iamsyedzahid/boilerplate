import { z } from "zod";
import { ROLES } from "@app/shared/auth-rules";
import { afterCursorFilter, decodeCursor, PAGE_LIMIT, toPage } from "@app/shared/pagination";
import { escapeLike, searchSchema } from "@app/shared/search";
import { requireRecentSignIn, requireStaff, type AuthContext } from "./auth";
import { GuardError, parseOrInvalid } from "./http";
import { rateLimit } from "./rate-limit";
import { serviceClient } from "./supabase";

// Effectively permanent; unsuspending lifts it.
const BAN_DURATION = "876000h";

const cursorParam = z.string().max(256).optional();

function cursorFrom(raw: string | undefined) {
  const cursor = decodeCursor(raw);
  if (raw && !cursor) throw new GuardError("invalid");
  return cursor;
}

const usersQuery = z.strictObject({ cursor: cursorParam, q: searchSchema.optional() });
const auditQuery = z.strictObject({ cursor: cursorParam });

/** Reads run with the staff member's own token, so RLS (has_role at aal2) still applies. */
// Input is parsed after the staff check, so non-staff get not_found whatever they send.
export async function listUsers(ctx: AuthContext, rawQuery: unknown) {
  await requireStaff(ctx, "moderator");
  const query = parseOrInvalid(usersQuery, rawQuery);
  const cursor = cursorFrom(query.cursor);
  let rows = ctx.supabase
    .from("profiles")
    .select("id, email, display_name, suspended_at, created_at, user_roles(role)")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_LIMIT + 1);
  // Typed text matches literally; profiles_email_trgm_idx serves the match.
  if (query.q) rows = rows.ilike("email", `%${escapeLike(query.q)}%`);
  if (cursor) rows = rows.or(afterCursorFilter(cursor));
  const { data, error } = await rows;
  if (error) throw error;
  return toPage(
    data.map(({ user_roles, ...row }) => ({ ...row, role: user_roles?.role ?? "user" })),
    PAGE_LIMIT,
  );
}

export async function listAudit(ctx: AuthContext, rawQuery: unknown) {
  await requireStaff(ctx, "admin");
  const query = parseOrInvalid(auditQuery, rawQuery);
  const cursor = cursorFrom(query.cursor);
  let rows = ctx.supabase
    .from("admin_audit_log")
    .select("id, actor_id, target_id, action, details, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_LIMIT + 1);
  if (cursor) rows = rows.or(afterCursorFilter(cursor));
  const { data, error } = await rows;
  if (error) throw error;
  return toPage(data, PAGE_LIMIT);
}

/** Maps the staff functions' SQL errors to neutral codes; anything else is a real failure. */
function staffError(error: { code?: string }) {
  if (error.code === "42501") return new GuardError("forbidden");
  if (error.code === "P0002") return new GuardError("not_found");
  return error;
}

const roleBody = z.strictObject({ userId: z.uuid(), role: z.enum(ROLES) });

export async function setRole(ctx: AuthContext, rawBody: unknown) {
  await requireStaff(ctx, "admin");
  requireRecentSignIn(ctx);
  await rateLimit("admin-write", { userId: ctx.userId });
  const body = parseOrInvalid(roleBody, rawBody);
  const { error } = await serviceClient().rpc("staff_set_role", {
    _actor: ctx.userId,
    _target: body.userId,
    _role: body.role,
  });
  if (error) throw staffError(error);
  return { ok: true };
}

const suspendBody = z.strictObject({ userId: z.uuid(), suspended: z.boolean() });

/**
 * The database change and its audit row commit first; the Auth ban follows. If the ban call fails
 * the request errors and can be retried, because both steps are idempotent.
 */
export async function setSuspended(ctx: AuthContext, rawBody: unknown) {
  await requireStaff(ctx, "moderator");
  requireRecentSignIn(ctx);
  await rateLimit("admin-write", { userId: ctx.userId });
  const body = parseOrInvalid(suspendBody, rawBody);
  const service = serviceClient();
  const { error } = await service.rpc("staff_set_suspended", {
    _actor: ctx.userId,
    _target: body.userId,
    _suspended: body.suspended,
  });
  if (error) throw staffError(error);
  const ban = await service.auth.admin.updateUserById(body.userId, {
    ban_duration: body.suspended ? BAN_DURATION : "none",
  });
  if (ban.error) throw ban.error;
  return { ok: true };
}
