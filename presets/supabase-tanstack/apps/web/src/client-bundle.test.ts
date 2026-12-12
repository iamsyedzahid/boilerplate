import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Everything a browser can download after `bun run build`.
const PUBLIC_DIR = join(import.meta.dirname, "..", ".output", "public");
const built = existsSync(PUBLIC_DIR);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

// CI runs this after the build, so there it can never be skipped; locally it runs once you build.
describe.skipIf(!built && !process.env["CI"])("built client bundle", () => {
  it("exists", () => {
    expect(built).toBe(true);
  });

  // supabase-js itself contains the bare prefix "sb_secret_" to recognise key types, so only a
  // prefix followed by key characters counts as a leaked key.
  it("contains no server secret name, secret key or the configured secret itself", () => {
    const secret = process.env["SUPABASE_SECRET_KEY"];
    const leaks = files(PUBLIC_DIR).filter((file) => {
      const text = readFileSync(file, "latin1");
      return (
        text.includes("SUPABASE_SECRET_KEY") ||
        /sb_secret_[A-Za-z0-9_-]{8,}/.test(text) ||
        text.includes("service_role") ||
        (secret !== undefined && secret.length > 0 && text.includes(secret))
      );
    });
    expect(leaks).toEqual([]);
  });
});
