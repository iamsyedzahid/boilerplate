// Refuses to run anywhere but a local stack: these tests create and delete real accounts.
export default function setup() {
  const url = new URL(process.env["SUPABASE_URL"] ?? "http://127.0.0.1:54321");
  const db = new URL(
    process.env["DATABASE_URL"] ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  );
  const local = new Set(["127.0.0.1", "localhost", "::1"]);
  if (!local.has(url.hostname) || !local.has(db.hostname))
    throw new Error("db-tests only run against a local Supabase stack (bun run db:start).");
}
