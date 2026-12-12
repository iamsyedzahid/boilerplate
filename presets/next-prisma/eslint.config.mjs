import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const shellMessage = "No shell or process execution: it turns any injected input into a command.";

const config = [
  ...nextVitals,
  ...nextTypescript,
  {
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      // Untrusted HTML is never rendered; text goes through React's escaping.
      "react/no-danger": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "child_process", message: shellMessage },
            { name: "node:child_process", message: shellMessage },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        { property: "$queryRawUnsafe", message: "Use the $queryRaw tagged template so values are bound as parameters." },
        { property: "$executeRawUnsafe", message: "Use the $executeRaw tagged template so values are bound as parameters." },
        { object: "window", property: "localStorage", message: "Tokens and personal data stay in httpOnly cookies." },
        { object: "window", property: "sessionStorage", message: "Tokens and personal data stay in httpOnly cookies." },
      ],
      "no-restricted-globals": [
        "error",
        { name: "localStorage", message: "Tokens and personal data stay in httpOnly cookies." },
        { name: "sessionStorage", message: "Tokens and personal data stay in httpOnly cookies." },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Untrusted HTML is never rendered." },
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/child_process$/]", message: shellMessage },
        { selector: "ImportExpression[source.value=/child_process$/]", message: shellMessage },
      ],
    },
  },
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "storage/**"] },
];

export default config;
