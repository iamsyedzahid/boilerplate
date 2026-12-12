import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, file = "src/probe.tsx"): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: file });
  return (result?.messages ?? []).map((message) => message.ruleId ?? "");
}

describe("security lint rules", () => {
  it.each([
    ["dangerouslySetInnerHTML", "export const A = () => <div dangerouslySetInnerHTML={{ __html: '' }} />;", "react/no-danger"],
    ["child_process import", 'import { exec } from "node:child_process";\nexec("ls");', "no-restricted-imports"],
    ["child_process require", 'const cp = require("child_process");\ncp.exec("ls");', "no-restricted-syntax"],
    ["$queryRawUnsafe", "declare const db: any;\ndb.$queryRawUnsafe('SELECT 1');", "no-restricted-properties"],
    ["$executeRawUnsafe", "declare const db: any;\ndb.$executeRawUnsafe('DELETE FROM x');", "no-restricted-properties"],
    ["eval", "eval('1');", "no-eval"],
    ["new Function", "new Function('return 1');", "no-new-func"],
    ["localStorage", "localStorage.setItem('token', 'x');", "no-restricted-globals"],
    ["window.sessionStorage", "window.sessionStorage.setItem('token', 'x');", "no-restricted-properties"],
  ])("rejects %s", async (_label, code, rule) => {
    expect(await ruleIds(code)).toContain(rule);
  });
});
