import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

// These modules promise to run in Node, edge runtimes and Bun, so they may
// use only web-standard globals. Node-only files are listed in the README.
const neutral = ["input", "sql", "redirect", "html", "headers", "csrf", "cookies", "ratelimit", "reauth", "uploads", "secrets"];

describe("runtime-neutral modules", () => {
  it.each(neutral)("%s uses no Node-only APIs", async (name) => {
    const source = await readFile(new URL(`../src/${name}.ts`, import.meta.url), "utf8");
    expect(source).not.toMatch(/from\s+["']node:|require\(|\bBuffer\b|\bprocess\.(?:env|argv|cwd|exit|on|nextTick|platform|versions|hrtime)\b|__dirname/);
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);
    expect(imports.every((specifier) => specifier === "zod")).toBe(true);
  });
});
