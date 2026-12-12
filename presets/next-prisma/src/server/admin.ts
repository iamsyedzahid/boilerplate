import "server-only";
import { Prisma, type AuditAction, type Role } from "@/generated/prisma/client";
import { z } from "zod";
import { canManageUser } from "@/lib/authz";
import { afterCursor, decodeCursor, keysetOrder, toPage, type Page } from "@/lib/pagination";
import { db } from "./db";

// Hard limit per page; the request never controls how many rows are read.
export const ADMIN_PAGE_SIZE = 25;

// Query strings of the admin lists. A repeated or oversized value is dropped
// rather than failing the page, so a bad link just shows the first page.
export const adminListQuery = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  cursor: z.string().max(200).optional().catch(undefined),
});

const userColumns = {
  id: true,
  name: true,
  email: true,
  role: true,
  suspended: true,
  emailVerified: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export type AdminUserRow = Prisma.UserGetPayload<{ select: typeof userColumns }>;

export async function listUsers(params: { search?: string; cursor?: string }): Promise<Page<AdminUserRow>> {
  const search = params.search?.trim();
  const rows = await db.user.findMany({
    select: userColumns,
    where: {
      AND: [
        afterCursor(decodeCursor(params.cursor)),
        search
          ? { OR: [{ email: { contains: search, mode: "insensitive" } }, { name: { contains: search, mode: "insensitive" } }] }
          : {},
      ],
    },
    orderBy: keysetOrder,
    take: ADMIN_PAGE_SIZE + 1,
  });
  return toPage(rows, ADMIN_PAGE_SIZE);
}

const auditColumns = {
  id: true,
  action: true,
  details: true,
  createdAt: true,
  actor: { select: { email: true } },
  target: { select: { email: true } },
} satisfies Prisma.AuditLogSelect;

export type AuditRow = Prisma.AuditLogGetPayload<{ select: typeof auditColumns }>;

export async function listAuditLogs(params: { cursor?: string }): Promise<Page<AuditRow>> {
  const rows = await db.auditLog.findMany({
    select: auditColumns,
    where: afterCursor(decodeCursor(params.cursor)),
    orderBy: keysetOrder,
    take: ADMIN_PAGE_SIZE + 1,
  });
  return toPage(rows, ADMIN_PAGE_SIZE);
}

export type AdminActionResult = { ok: true } | { ok: false; reason: "self" | "not_found" };

interface AdminChange {
  actorId: string;
  targetUserId: string;
  idempotencyKey: string;
}

// The audit row and the change commit together. A retried submission reuses its
// idempotency key: the first attempt's audit row makes the retry a no-op.
async function applyAudited(
  change: AdminChange,
  action: AuditAction,
  apply: (tx: Prisma.TransactionClient) => Promise<Prisma.InputJsonObject | null>,
): Promise<AdminActionResult> {
  if (!canManageUser(change.actorId, change.targetUserId)) return { ok: false, reason: "self" };
  try {
    return await db.$transaction(async (tx) => {
      const done = await tx.auditLog.findUnique({ where: { idempotencyKey: change.idempotencyKey }, select: { id: true } });
      if (done) return { ok: true } as const;
      const details = await apply(tx);
      if (!details) return { ok: false, reason: "not_found" } as const;
      await tx.auditLog.create({
        data: {
          action,
          actorId: change.actorId,
          targetUserId: change.targetUserId,
          details,
          idempotencyKey: change.idempotencyKey,
        },
      });
      return { ok: true } as const;
    });
  } catch (error) {
    // Two concurrent retries: the loser hits the unique key after the winner committed.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { ok: true };
    throw error;
  }
}

export function changeRole(change: AdminChange & { role: Role }): Promise<AdminActionResult> {
  return applyAudited(change, "role_changed", async (tx) => {
    const before = await tx.user.findUnique({ where: { id: change.targetUserId }, select: { role: true } });
    if (!before) return null;
    await tx.user.update({ where: { id: change.targetUserId }, data: { role: change.role } });
    return { from: before.role, to: change.role };
  });
}

export function setSuspended(change: AdminChange & { suspended: boolean }): Promise<AdminActionResult> {
  return applyAudited(change, change.suspended ? "user_suspended" : "user_reinstated", async (tx) => {
    const before = await tx.user.findUnique({ where: { id: change.targetUserId }, select: { suspended: true } });
    if (!before) return null;
    await tx.user.update({ where: { id: change.targetUserId }, data: { suspended: change.suspended } });
    // Ending sessions makes the suspension take effect immediately, not at next sign-in.
    if (change.suspended) await tx.session.deleteMany({ where: { userId: change.targetUserId } });
    return { from: before.suspended, to: change.suspended };
  });
}
