// @ts-check
// Shareable ESLint flat config. Plain JavaScript so any project can import it
// from eslint.config.* without a TypeScript loader. It sets rules only; the
// project supplies its own parser (typescript-eslint, or espree for JS).
//
//   import security from "./security/lint.mjs";
//   export default [...yourConfig, ...security];

const shell = "No shell or child processes: one injected value becomes a command. Use the process module's commandRunner.";
const storage = "Tokens and personal data stay in HttpOnly cookies; any injected script can read Web Storage.";
const html = "Untrusted HTML is never rendered. Use textContent, framework escaping, or the html module.";

const htmlSyntax = [
  { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: html },
  { selector: "Property[key.name='dangerouslySetInnerHTML']", message: html },
  { selector: "AssignmentExpression > MemberExpression.left[property.name=/^(innerHTML|outerHTML)$/]", message: html },
  { selector: "CallExpression[callee.property.name='insertAdjacentHTML']", message: html },
  { selector: "CallExpression[callee.property.name='createContextualFragment']", message: html },
];

const shellSyntax = [
  { selector: "CallExpression[callee.name='require'][arguments.0.value=/^(node:)?child_process$/]", message: shell },
  { selector: "ImportExpression[source.value=/^(node:)?child_process$/]", message: shell },
];

/** @type {import("eslint").Linter.Config[]} */
const security = [
  {
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "child_process", message: shell },
            { name: "node:child_process", message: shell },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        { property: "$queryRawUnsafe", message: "Use the $queryRaw tagged template so values are bound as parameters." },
        { property: "$executeRawUnsafe", message: "Use the $executeRaw tagged template so values are bound as parameters." },
        { object: "window", property: "localStorage", message: storage },
        { object: "window", property: "sessionStorage", message: storage },
        { object: "globalThis", property: "localStorage", message: storage },
        { object: "globalThis", property: "sessionStorage", message: storage },
        { object: "document", property: "write", message: html },
        { object: "document", property: "writeln", message: html },
      ],
      "no-restricted-globals": [
        "error",
        { name: "localStorage", message: storage },
        { name: "sessionStorage", message: storage },
      ],
      "no-restricted-syntax": ["error", ...htmlSyntax, ...shellSyntax],
    },
  },
  {
    // The process module is the single audited place that may start a child process.
    files: ["**/process.ts", "**/process.js"],
    rules: {
      "no-restricted-imports": "off",
      "no-restricted-syntax": ["error", ...htmlSyntax],
    },
  },
];

export default security;
