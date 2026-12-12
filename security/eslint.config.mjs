import tseslint from "typescript-eslint";
import security from "./src/lint.mjs";

export default tseslint.config(
  { ignores: ["node_modules/**", "coverage/**"] },
  ...tseslint.configs.strict,
  ...security,
  {
    // Tests feed javascript: URLs to the code under test as attack input.
    files: ["tests/**"],
    rules: { "no-script-url": "off" },
  },
);
