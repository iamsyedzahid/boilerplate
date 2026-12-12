import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asClaims, createUser, deleteUser, sql, type TestUser } from "./helpers";

describe("mfa_and_session policy", () => {
  it("is RESTRICTIVE on every public table", async () => {
    const missing = await sql`
      select c.relname from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and not exists (
          select 1 from pg_policies p
          where p.schemaname = 'public' and p.tablename = c.relname
            and p.policyname = 'mfa_and_session' and p.permissive = 'RESTRICTIVE'
            and p.cmd = 'ALL' and p.roles = '{authenticated}'
        )`;
    expect(missing.map((r) => r["relname"])).toEqual([]);
  });

  it("is RESTRICTIVE on storage.objects, so files follow the same rule", async () => {
    const [row] = await sql`
      select count(*)::int as n from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'mfa_and_session'
        and permissive = 'RESTRICTIVE' and cmd = 'ALL' and roles = '{authenticated}'`;
    expect(row?.["n"]).toBe(1);
  });

  it("has row level security turned on for every public table", async () => {
    const off = await sql`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`;
    expect(off.map((r) => r["relname"])).toEqual([]);
  });
});

describe("ended sessions", () => {
  let user: TestUser;
  beforeAll(async () => {
    user = await createUser();
  });
  afterAll(async () => {
    await deleteUser(user);
  });

  it("stop reading data at once", async () => {
    const rows = await asClaims(
      { sub: user.id, aal: "aal1", session_id: "00000000-0000-4000-8000-000000000000" },
      (tx) => tx`select id from public.profiles`,
    );
    expect(rows).toHaveLength(0);
  });

  it("refuse an aal1 token once an authenticator is verified", async () => {
    const [session] = await sql`select id from auth.sessions where user_id = ${user.id} limit 1`;
    const factor = crypto.randomUUID();
    await sql`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
              values (${factor}, ${user.id}, 'test', 'totp', 'verified', now(), now(), 'x')`;
    try {
      const rows = await asClaims(
        { sub: user.id, aal: "aal1", session_id: String(session?.["id"]) },
        (tx) => tx`select id from public.profiles`,
      );
      expect(rows).toHaveLength(0);
    } finally {
      await sql`delete from auth.mfa_factors where id = ${factor}`;
    }
  });
});
