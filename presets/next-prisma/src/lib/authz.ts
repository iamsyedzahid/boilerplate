// Pure access rules, kept free of framework imports so they are unit tested
// and shared by page guards and server actions.

export type Role = "user" | "admin";

export interface AccessUser {
  id: string;
  role: string;
  suspended: boolean;
}

export type AccessDenial = "unauthenticated" | "suspended" | "forbidden";

export type AccessResult = { ok: true } | { ok: false; reason: AccessDenial };

const rank: Record<Role, number> = { user: 0, admin: 1 };

function isRole(value: string): value is Role {
  return value in rank;
}

export function checkAccess(user: AccessUser | null | undefined, required: Role): AccessResult {
  if (!user) return { ok: false, reason: "unauthenticated" };
  if (user.suspended) return { ok: false, reason: "suspended" };
  // An unknown role from the database grants nothing rather than failing open.
  if (!isRole(user.role) || rank[user.role] < rank[required]) return { ok: false, reason: "forbidden" };
  return { ok: true };
}

// Admins acting on themselves could demote or lock out the last admin.
export function canManageUser(actorId: string, targetUserId: string): boolean {
  return actorId !== targetUserId;
}
