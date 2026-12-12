import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { EnvError, isPublicName, looksSecret, parseEnv, publicSecretNames } from "../src/secrets";
import { scanBundle } from "../src/secrets-scan";

describe("publicSecretNames", () => {
  it.each(["NEXT_PUBLIC_PAYMENTS_SECRET_KEY", "VITE_API_TOKEN", "EXPO_PUBLIC_SERVICE_ROLE_KEY", "PUBLIC_DATABASE_URL", "VITE_JWT_SIGNING_KEY", "NEXT_PUBLIC_password", "VITE_EXAMPLE_API_KEY", "VITE_CLOUD_ACCESS_KEY_ID", "PUBLIC_WEBHOOK_URL"])(
    "flags %s",
    (name) => {
      expect(publicSecretNames([name])).toEqual([name]);
    },
  );

  it.each(["NEXT_PUBLIC_APP_NAME", "VITE_API_URL", "EXPO_PUBLIC_ANON_KEY", "SECRET_KEY", "DATABASE_URL", "MY_PUBLIC_TOKEN"])("allows %s", (name) => {
    expect(publicSecretNames([name])).toEqual([]);
  });

  it("allows reviewed exceptions only by exact name", () => {
    expect(publicSecretNames(["VITE_MAPS_API_KEY", "VITE_OTHER_API_KEY"], { allowPublic: ["VITE_MAPS_API_KEY"] })).toEqual(["VITE_OTHER_API_KEY"]);
  });

  it("classifies names", () => {
    expect(isPublicName("VITE_X")).toBe(true);
    expect(isPublicName("X_VITE_")).toBe(false);
    expect(looksSecret("SMTP_URL")).toBe(true);
    expect(looksSecret("APP_URL")).toBe(false);
  });
});

describe("parseEnv", () => {
  it("parses a valid environment", () => {
    const schema = z.object({ VITE_APP_NAME: z.string(), SESSION_SECRET: z.string().min(32) });
    expect(parseEnv(schema, { VITE_APP_NAME: "Example", SESSION_SECRET: "s".repeat(32), OTHER: "ignored" })).toEqual({
      VITE_APP_NAME: "Example",
      SESSION_SECRET: "s".repeat(32),
    });
  });

  it("refuses a schema that would publish a secret, before reading values", () => {
    const schema = z.object({ VITE_SESSION_SECRET: z.string() });
    expect(() => parseEnv(schema, { VITE_SESSION_SECRET: "x" })).toThrow(/VITE_SESSION_SECRET/);
  });

  it("names invalid variables without echoing their values", () => {
    const schema = z.object({ SESSION_SECRET: z.string().min(32), PORT: z.coerce.number().int() });
    const secret = "short-but-real-secret-value";
    let error: unknown;
    try {
      parseEnv(schema, { SESSION_SECRET: secret, PORT: "nope" });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(EnvError);
    expect((error as Error).message).toContain("SESSION_SECRET");
    expect((error as Error).message).toContain("PORT");
    expect((error as Error).message).not.toContain(secret);
  });
});

describe("scanBundle", () => {
  let dir: string;
  const secret = "sk_example_0123456789abcdef";

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "bundle-"));
    await mkdir(path.join(dir, "assets", "nested"), { recursive: true });
    await writeFile(path.join(dir, "index.html"), "<script src=/assets/app.js></script>");
    await writeFile(path.join(dir, "assets", "app.js"), `const k = "${secret}";`);
    await writeFile(path.join(dir, "assets", "nested", "chunk.mjs"), "console.log(process.env.SESSION_SECRET)");
    await writeFile(path.join(dir, "assets", "escaped.json"), JSON.stringify({ v: 'quote"secret\\value' }));
    await writeFile(path.join(dir, "assets", "photo.png"), secret);
    await writeFile(path.join(dir, "assets", "near.js"), "NEXT_PUBLIC_SESSION_SECRET_NAME; MY_SESSION_SECRET");
    const outside = await mkdtemp(path.join(tmpdir(), "outside-"));
    await writeFile(path.join(outside, "leak.js"), secret);
    try {
      await symlink(outside, path.join(dir, "linked"), "junction");
    } catch {
      // Creating links can need extra rights on Windows; the walk is still covered by the other files.
    }
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("finds values and names, including JSON-escaped values", async () => {
    const findings = await scanBundle(dir, { PAYMENTS_SECRET_KEY: secret, SESSION_SECRET: undefined, ODD: 'quote"secret\\value' });
    expect(findings).toEqual(
      expect.arrayContaining([
        { file: "assets/app.js", name: "PAYMENTS_SECRET_KEY", match: "value" },
        { file: "assets/nested/chunk.mjs", name: "SESSION_SECRET", match: "name" },
        { file: "assets/escaped.json", name: "ODD", match: "value" },
      ]),
    );
    expect(findings).toHaveLength(3);
  });

  it("skips binary assets, symlinks and short values", async () => {
    const findings = await scanBundle(dir, { PAYMENTS_SECRET_KEY: secret, SHORT: "app" });
    expect(findings.map((finding) => finding.file)).toEqual(["assets/app.js"]);
  });

  it("refuses names that are not environment variable names", async () => {
    await expect(scanBundle(dir, { "A.*": "x" })).rejects.toThrow(RangeError);
  });
});
