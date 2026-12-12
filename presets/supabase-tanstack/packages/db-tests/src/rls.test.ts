import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asClaims, createUser, deleteUser, insertSession, sql, type TestUser } from "./helpers";

let alice: TestUser;
let bob: TestUser;
let staff: TestUser;

beforeAll(async () => {
  [alice, bob, staff] = await Promise.all([createUser(), createUser(), createUser()]);
  await sql`insert into public.user_roles (user_id, role) values (${staff.id}, 'admin')`;
});

afterAll(async () => {
  await Promise.all([alice, bob, staff].map(deleteUser));
});

describe("profiles", () => {
  it("are created at sign-up and readable only by their owner", async () => {
    const own = await alice.client.from("profiles").select("id").eq("id", alice.id);
    expect(own.data).toEqual([{ id: alice.id }]);
    const other = await alice.client.from("profiles").select("id").eq("id", bob.id);
    expect(other.data).toEqual([]);
  });

  it("let the owner rename themselves but not someone else", async () => {
    await alice.client.from("profiles").update({ display_name: "Alice" }).eq("id", alice.id);
    await alice.client.from("profiles").update({ display_name: "Hacked" }).eq("id", bob.id);
    const [a] = await sql`select display_name from public.profiles where id = ${alice.id}`;
    const [b] = await sql`select display_name from public.profiles where id = ${bob.id}`;
    expect(a?.["display_name"]).toBe("Alice");
    expect(b?.["display_name"]).toBeNull();
  });

  it("never let a person clear their own suspension", async () => {
    const result = await alice.client
      .from("profiles")
      .update({ suspended_at: null })
      .eq("id", alice.id);
    expect(result.error?.code).toBe("42501");
  });

  it("are hidden from anonymous visitors", async () => {
    const [row] = await sql`select has_table_privilege('anon', 'public.profiles', 'select') as ok`;
    expect(row?.["ok"]).toBe(false);
  });
});

describe("roles and audit log", () => {
  it("cannot be written through the API", async () => {
    const grant = await alice.client
      .from("user_roles")
      .insert({ user_id: alice.id, role: "admin" });
    expect(grant.error).not.toBeNull();
    const audit = await alice.client.from("admin_audit_log").insert({ action: "role.set" });
    expect(audit.error).not.toBeNull();
    const rpc = await alice.client.rpc("staff_set_role", {
      _actor: alice.id,
      _target: bob.id,
      _role: "admin",
    });
    expect(rpc.error).not.toBeNull();
  });

  it("give staff powers only with an aal2 token", async () => {
    const session = await insertSession(staff.id);
    const aal1 = await asClaims(
      { sub: staff.id, aal: "aal1", session_id: session },
      (tx) => tx`select count(*)::int as n from public.profiles`,
    );
    const aal2 = await asClaims(
      { sub: staff.id, aal: "aal2", session_id: session },
      (tx) => tx`select count(*)::int as n from public.profiles`,
    );
    expect(aal1[0]?.["n"]).toBe(1);
    expect(aal2[0]?.["n"]).toBeGreaterThanOrEqual(3);
  });

  it("record every staff change in the same transaction", async () => {
    await sql`select public.staff_set_suspended(${staff.id}, ${bob.id}, true)`;
    await sql`select public.staff_set_suspended(${staff.id}, ${bob.id}, true)`;
    const rows = await sql`select action from public.admin_audit_log where target_id = ${bob.id}`;
    expect(rows.map((r) => r["action"])).toEqual(["user.suspend"]);
  });

  it("refuse a non-admin actor", async () => {
    await expect(
      sql`select public.staff_set_role(${alice.id}, ${bob.id}, 'admin')`,
    ).rejects.toThrow(/not an admin/);
  });
});
