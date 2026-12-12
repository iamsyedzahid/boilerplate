import { describe, expect, it } from "vitest";
import { admin, createUser, sql } from "./helpers";

describe("account deletion", () => {
  it("every foreign key to auth.users or profiles cascades or sets null", async () => {
    const unsafe = await sql`
      select conrelid::regclass::text as tbl, conname
      from pg_constraint
      where contype = 'f'
        and confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
        and connamespace = 'public'::regnamespace
        and confdeltype not in ('c', 'n')`;
    expect(unsafe).toEqual([]);
  });

  it("removes owned rows and keeps the audit trail without the person", async () => {
    const [actor, target] = await Promise.all([createUser(), createUser()]);
    await sql`insert into public.user_roles (user_id, role) values (${actor.id}, 'admin')`;
    await sql`select public.staff_set_role(${actor.id}, ${target.id}, 'moderator')`;

    const removed = await admin.auth.admin.deleteUser(target.id);
    expect(removed.error).toBeNull();

    const left = await sql`
      select (select count(*) from public.profiles where id = ${target.id})::int as profiles,
             (select count(*) from public.user_roles where user_id = ${target.id})::int as roles`;
    expect(left[0]).toEqual({ profiles: 0, roles: 0 });

    const audit =
      await sql`select target_id from public.admin_audit_log where actor_id = ${actor.id}`;
    expect(audit).toEqual([{ target_id: null }]);

    await admin.auth.admin.deleteUser(actor.id);
  });
});
