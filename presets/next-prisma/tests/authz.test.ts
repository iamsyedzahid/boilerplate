import { describe, expect, it } from "vitest";
import { canManageUser, checkAccess } from "@/lib/authz";

const user = { id: "u1", role: "user", suspended: false };
const admin = { id: "a1", role: "admin", suspended: false };

describe("checkAccess", () => {
  it("denies anonymous visitors", () => {
    expect(checkAccess(null, "user")).toEqual({ ok: false, reason: "unauthenticated" });
    expect(checkAccess(undefined, "admin")).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("denies suspended accounts even when they are admins", () => {
    expect(checkAccess({ ...admin, suspended: true }, "user")).toEqual({ ok: false, reason: "suspended" });
  });

  it("lets users reach user pages but not admin pages", () => {
    expect(checkAccess(user, "user")).toEqual({ ok: true });
    expect(checkAccess(user, "admin")).toEqual({ ok: false, reason: "forbidden" });
  });

  it("lets admins reach both", () => {
    expect(checkAccess(admin, "user")).toEqual({ ok: true });
    expect(checkAccess(admin, "admin")).toEqual({ ok: true });
  });

  it("fails closed on an unknown role", () => {
    expect(checkAccess({ ...user, role: "owner" }, "user")).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("canManageUser", () => {
  it("blocks admins from acting on their own account", () => {
    expect(canManageUser("a1", "a1")).toBe(false);
    expect(canManageUser("a1", "u1")).toBe(true);
  });
});
