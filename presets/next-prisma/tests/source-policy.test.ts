import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = path.join(process.cwd(), "src");

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

const sourceFiles = filesUnder(src).filter((file) => /\.tsx?$/.test(file));
const read = (file: string) => readFileSync(file, "utf8");

describe("server-only boundary", () => {
  const serverFiles = sourceFiles.filter(
    (file) =>
      file.startsWith(path.join(src, "server")) ||
      file === path.join(src, "env", "server.ts") ||
      /[\\/]route\.ts$/.test(file) ||
      read(file).startsWith('"use server"'),
  );

  it("covers the server modules", () => {
    expect(serverFiles.length).toBeGreaterThan(8);
  });

  it.each(serverFiles.map((file) => [path.relative(src, file)]))("%s imports server-only", (relative) => {
    expect(read(path.join(src, relative))).toMatch(/^import "server-only";$/m);
  });
});

describe("browser-exposed environment", () => {
  const secretLike = /SECRET|PASSWORD|TOKEN|PRIVATE|KEY|DATABASE|SMTP|CREDENTIAL/;
  const publicNames = new Set<string>();
  for (const file of [...sourceFiles, path.join(process.cwd(), ".env.example")]) {
    for (const match of read(file).matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) publicNames.add(match[0]);
  }

  it("finds the public variables", () => {
    expect(publicNames.has("NEXT_PUBLIC_APP_NAME")).toBe(true);
  });

  it.each([...publicNames].map((name) => [name]))("%s does not look like a secret", (name) => {
    expect(name).not.toMatch(secretLike);
  });

  it("keeps server variables out of the NEXT_PUBLIC_ namespace", () => {
    expect(read(path.join(src, "env", "server.ts"))).not.toContain("NEXT_PUBLIC_");
  });
});
