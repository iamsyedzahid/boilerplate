import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import security from "./src/lint.mjs";

// ESLint 10's own defineConfig replaces the deprecated tseslint.config helper.
export default defineConfig(
  { ignores: ["node_modules/**", "coverage/**"] },
  tseslint.configs.strict,
  security,
  {
    // Tests feed javascript: URLs to the code under test as attack input.
    files: ["tests/**"],
    rules: { "no-script-url": "off" },
  },
);
