import { escapeLike } from "@app/shared/search";
import { describe, expect, it } from "vitest";
import { sql } from "./helpers";

describe("database functions", () => {
  it("pin search_path to '' on every SECURITY DEFINER function we own", async () => {
    const unpinned = await sql`
      select n.nspname || '.' || p.proname as fn from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and p.prosecdef
        and not coalesce(p.proconfig, '{}') @> array['search_path=""']`;
    expect(unpinned.map((r) => r["fn"])).toEqual([]);
  });

  it("never run dynamic SQL except through format()", async () => {
    const unsafe = await sql`
      select n.nspname || '.' || p.proname as fn from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private')
        and p.prosrc ~* '\\mexecute\\M' and p.prosrc !~* '\\mexecute\\s+format\\s*\\('`;
    expect(unsafe.map((r) => r["fn"])).toEqual([]);
  });

  it("are not executable by anon", async () => {
    const open = await sql`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`;
    expect(open.map((r) => r["proname"])).toEqual([]);
  });
});

describe("escapeLike", () => {
  it("makes wildcards match only themselves in ILIKE", async () => {
    const [row] = await sql`
      select 'anything' ilike ${`%${escapeLike("%")}%`} as percent,
             'a' ilike ${escapeLike("_")} as underscore,
             '50%' ilike ${`%${escapeLike("%")}%`} as literal`;
    expect(row).toEqual({ percent: false, underscore: false, literal: true });
  });
});

describe("rate_limit_hit", () => {
  it("allows up to the limit in a window, then refuses", async () => {
    const key = `test:${crypto.randomUUID()}`;
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const [row] = await sql`select public.rate_limit_hit(${key}, 3, 60) as ok`;
      results.push(row?.["ok"] as boolean);
    }
    expect(results).toEqual([true, true, true, false]);
    const [row] = await sql`select hits from private.rate_limit_hits where key = ${key}`;
    expect(row?.["hits"]).toBe(4);
  });

  it("prunes windows older than a day", async () => {
    const key = `test:${crypto.randomUUID()}`;
    await sql`insert into private.rate_limit_hits (key, window_start) values (${key}, now() - interval '2 days')`;
    await sql`select public.rate_limit_hit(${`test:${crypto.randomUUID()}`}, 1, 60)`;
    const rows = await sql`select 1 from private.rate_limit_hits where key = ${key}`;
    expect(rows).toHaveLength(0);
  });

  it("cannot be called or read with an API token", async () => {
    const [row] = await sql`
      select has_function_privilege('authenticated', 'public.rate_limit_hit(text,integer,integer)', 'execute') as fn,
             has_table_privilege('authenticated', 'private.rate_limit_hits', 'select') as tbl`;
    expect(row).toEqual({ fn: false, tbl: false });
  });
});
