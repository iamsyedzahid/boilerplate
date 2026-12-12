import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";
import security from "../src/lint.mjs";

// Only the shareable config plus a parser, so the test proves what a project
// gets from lint.mjs alone.
const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [
    { files: ["**/*.ts", "**/*.tsx"], languageOptions: {
        parser: tseslint.parser,
        // no-implied-eval only fires on timers it can resolve to the global.
        globals: { setTimeout: "readonly", setInterval: "readonly", window: "readonly", document: "readonly", location: "readonly" }, parserOptions: { ecmaFeatures: { jsx: true } } } },
    ...security,
  ],
});

async function ruleIds(code: string, file = "src/probe.tsx"): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: file });
  return (result?.messages ?? []).map((message) => message.ruleId ?? message.message);
}

describe("security lint config", () => {
  it.each([
    ["eval", "eval('1');", "no-eval"],
    ["indirect eval", "globalThis.eval('1');", "no-eval"],
    ["new Function", "new Function('return 1');", "no-new-func"],
    ["Function call", "Function('return 1')();", "no-new-func"],
    ["string setTimeout", "setTimeout('alert(1)', 10);", "no-implied-eval"],
    ["javascript: URL", "location.href = 'javascript:alert(1)';", "no-script-url"],
    ["child_process import", 'import { exec } from "child_process";\nexec("ls");', "no-restricted-imports"],
    ["node:child_process import", 'import { execFile } from "node:child_process";\nexecFile("ls");', "no-restricted-imports"],
    ["child_process require", 'const cp = require("child_process");\ncp.exec("ls");', "no-restricted-syntax"],
    ["child_process dynamic import", 'await import("node:child_process");', "no-restricted-syntax"],
    ["dangerouslySetInnerHTML JSX", "export const A = () => <div dangerouslySetInnerHTML={{ __html: '' }} />;", "no-restricted-syntax"],
    ["dangerouslySetInnerHTML createElement", "declare const h: any;\nh('div', { dangerouslySetInnerHTML: { __html: '' } });", "no-restricted-syntax"],
    ["innerHTML", "declare const el: HTMLElement;\nel.innerHTML = '<b>x</b>';", "no-restricted-syntax"],
    ["innerHTML append", "declare const el: HTMLElement;\nel.innerHTML += '<b>x</b>';", "no-restricted-syntax"],
    ["outerHTML", "declare const el: HTMLElement;\nel.outerHTML = '<b>x</b>';", "no-restricted-syntax"],
    ["insertAdjacentHTML", "declare const el: HTMLElement;\nel.insertAdjacentHTML('beforeend', '<b>x</b>');", "no-restricted-syntax"],
    ["createContextualFragment", "declare const r: Range;\nr.createContextualFragment('<b>x</b>');", "no-restricted-syntax"],
    ["document.write", "document.write('<b>x</b>');", "no-restricted-properties"],
    ["$queryRawUnsafe", "declare const db: any;\ndb.$queryRawUnsafe('SELECT 1');", "no-restricted-properties"],
    ["$executeRawUnsafe", "declare const db: any;\ndb.$executeRawUnsafe('DELETE FROM x');", "no-restricted-properties"],
    ["localStorage", "localStorage.setItem('token', 'x');", "no-restricted-globals"],
    ["sessionStorage", "sessionStorage.getItem('token');", "no-restricted-globals"],
    ["window.localStorage", "window.localStorage.setItem('token', 'x');", "no-restricted-properties"],
    ["globalThis.sessionStorage", "globalThis.sessionStorage.setItem('token', 'x');", "no-restricted-properties"],
  ])("rejects %s", async (_label, code, rule) => {
    expect(await ruleIds(code)).toContain(rule);
  });

  it("lets the process module import child_process", async () => {
    expect(await ruleIds('import { execFile } from "node:child_process";\nexecFile("/bin/ls", []);', "src/security/process.ts")).toEqual([]);
  });

  it("still bans HTML sinks inside the process module", async () => {
    expect(await ruleIds("declare const el: HTMLElement;\nel.innerHTML = 'x';", "src/process.ts")).toContain("no-restricted-syntax");
  });

  it("accepts safe equivalents", async () => {
    const safe = [
      "declare const el: HTMLElement;",
      "el.textContent = '<b>x</b>';",
      "const read = el.innerHTML;",
      "setTimeout(() => {}, 10);",
      "declare const db: any;",
      "db.$queryRaw`SELECT ${read}`;",
      "export const A = () => <div title={read} />;",
    ].join("\n");
    expect(await ruleIds(safe)).toEqual([]);
  });
});
