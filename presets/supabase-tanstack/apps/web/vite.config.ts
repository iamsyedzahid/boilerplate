import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";

export default defineConfig(({ command }) => ({
  server: { port: 3000 },
  envDir: "./",
  plugins: [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      // The build fails if browser code imports anything under lib/server, so the secret key and
      // staff logic can never be bundled for the client.
      importProtection: { behavior: "error", client: { files: ["**/lib/server/**"] } },
    }),
    // Standalone Node server in .output/, run with `bun run start` (or node) on any host.
    ...(command === "build" ? [nitro({ preset: "node-server" })] : []),
    viteReact(),
  ],
}));
