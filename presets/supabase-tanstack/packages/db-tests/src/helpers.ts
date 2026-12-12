import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import postgres from "postgres";
import type { Database } from "@app/shared/database.types";

const url = process.env["SUPABASE_URL"] ?? "http://127.0.0.1:54321";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy it from \`bunx supabase status\`.`);
  return value;
}

export const sql = postgres(
  process.env["DATABASE_URL"] ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  { max: 2, onnotice: () => {} },
);

export const admin = createClient<Database>(url, required("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export type TestUser = { id: string; email: string; client: SupabaseClient<Database> };

/** A confirmed account with a signed-in client whose requests carry that person's token. */
export async function createUser(): Promise<TestUser> {
  const email = `test-${randomUUID()}@example.test`;
  const password = `pw-${randomUUID()}`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  const client = createClient<Database>(url, required("SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return { id: created.data.user.id, email, client };
}

export async function deleteUser(user: TestUser) {
  await admin.auth.admin.deleteUser(user.id);
}

/**
 * Runs `query` as the authenticated role with hand-made claims, inside a rolled-back transaction.
 * Used where a real aal2 token would need a live authenticator app.
 */
export async function asClaims<T>(
  claims: { sub: string; aal: "aal1" | "aal2"; session_id: string },
  query: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  await sql
    .begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ ...claims, role: "authenticated" })}, true)`;
      await tx`set local role authenticated`;
      result = await query(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
  return result as T;
}

class Rollback extends Error {}

/** A real auth.sessions row, so private.session_ok() accepts hand-made claims for this user. */
export async function insertSession(userId: string) {
  const id = randomUUID();
  await sql`insert into auth.sessions (id, user_id, aal, created_at, updated_at)
            values (${id}, ${userId}, 'aal2', now(), now())`;
  return id;
}
