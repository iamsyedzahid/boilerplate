import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./src/global-setup.ts"],
    // Tests share one database; running files one at a time keeps their users from colliding.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
