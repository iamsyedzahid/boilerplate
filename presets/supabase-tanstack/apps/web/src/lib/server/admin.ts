import { z } from "zod";
import { ROLES } from "@app/shared/auth-rules";
import { afterCursorFilter, decodeCursor, PAGE_LIMIT, toPage } from "@app/shared/pagination";
import { requireStaff, type AuthContext } from "./auth";
import { GuardError } from "./http";
import { serviceClient } from "./supabase";

// Effectively permanent; unsuspending lifts it.
const BAN_DURATION = "876000h";

function cursorFrom(url: URL) {
  const raw = url.searchParams.get("cursor");
  const cursor = decodeCursor(raw);
  if (raw && !cursor) throw new GuardError("invalid");
  return cursor;
}

/** Reads run with the staff member's own token, so RLS (has_role at aal2) still applies. */
export async function listUsers(ctx: AuthContext, url: URL) {
  await requireStaff(ctx, "moderator");
  const cursor = cursorFrom(url);
  let query = ctx.supabase
    .from("profiles")
    .select("id, email, display_name, suspended_at, created_at, user_roles(role)")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_LIMIT + 1);
  if (cursor) query = query.or(afterCursorFilter(cursor));
  const { data, error } = await query;
  if (error) throw error;
  return toPage(
    data.map(({ user_roles, ...row }) => ({ ...row, role: user_roles?.role ?? "user" })),
    PAGE_LIMIT,
  );
}

export async function listAudit(ctx: AuthContext, url: URL) {
  await requireStaff(ctx, "admin");
  const cursor = cursorFrom(url);
  let query = ctx.supabase
    .from("admin_audit_log")
    .select("id, actor_id, target_id, action, details, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_LIMIT + 1);
  if (cursor) query = query.or(afterCursorFilter(cursor));
  const { data, error } = await query;
  if (error) throw error;
  return toPage(data, PAGE_LIMIT);
}

/** Maps the staff functions' SQL errors to neutral codes; anything else is a real failure. */
function staffError(error: { code?: string }) {
  if (error.code === "42501") return new GuardError("forbidden");
  if (error.code === "P0002") return new GuardError("not_found");
  return error;
}

const roleBody = z.object({ userId: z.uuid(), role: z.enum(ROLES) });

export async function setRole(ctx: AuthContext, body: unknown) {
  await requireStaff(ctx, "admin");
  const parsed = roleBody.safeParse(body);
  if (!parsed.success) throw new GuardError("invalid");
  const { error } = await serviceClient().rpc("staff_set_role", {
    _actor: ctx.userId,
    _target: parsed.data.userId,
    _role: parsed.data.role,
  });
  if (error) throw staffError(error);
  return { ok: true };
}

const suspendBody = z.object({ userId: z.uuid(), suspended: z.boolean() });

/**
 * The database change and its audit row commit first; the Auth ban follows. If the ban call fails
 * the request errors and can be retried, because both steps are idempotent.
 */
export async function setSuspended(ctx: AuthContext, body: unknown) {
  await requireStaff(ctx, "moderator");
  const parsed = suspendBody.safeParse(body);
  if (!parsed.success) throw new GuardError("invalid");
  const service = serviceClient();
  const { error } = await service.rpc("staff_set_suspended", {
    _actor: ctx.userId,
    _target: parsed.data.userId,
    _suspended: parsed.data.suspended,
  });
  if (error) throw staffError(error);
  const ban = await service.auth.admin.updateUserById(parsed.data.userId, {
    ban_duration: parsed.data.suspended ? BAN_DURATION : "none",
  });
  if (ban.error) throw ban.error;
  return { ok: true };
}
