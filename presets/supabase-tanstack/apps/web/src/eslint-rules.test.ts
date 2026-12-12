import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, file = "src/probe.tsx") {
  const [result] = await eslint.lintText(code, { filePath: file });
  return result?.messages.map((message) => message.ruleId) ?? [];
}

describe("lint guards", () => {
  it.each([
    ["eval", `eval("1");`, "no-eval"],
    ["new Function", `new Function("return 1");`, "no-new-func"],
    [
      "child_process",
      `import { exec } from "node:child_process"; exec("ls");`,
      "no-restricted-imports",
    ],
    [
      "dangerouslySetInnerHTML",
      `export const A = () => <div dangerouslySetInnerHTML={{ __html: "x" }} />;`,
      "no-restricted-syntax",
    ],
    ["innerHTML", `document.body.innerHTML = "x";`, "no-restricted-syntax"],
    [
      "server env in the browser",
      `export const k = import.meta.env.SUPABASE_SECRET_KEY;`,
      "no-restricted-syntax",
    ],
  ])("refuse %s", async (_name, code, rule) => {
    expect(await ruleIds(code)).toContain(rule);
  });
});
