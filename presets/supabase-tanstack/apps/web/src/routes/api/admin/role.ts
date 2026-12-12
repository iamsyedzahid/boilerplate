import { createFileRoute } from "@tanstack/react-router";
import { setRole } from "@/lib/server/admin";
import { authenticateLimited } from "@/lib/server/rate-limit";
import { handle, json, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/admin/role")({
  server: {
    handlers: {
      POST: handle(async (request) =>
        json(
          await setRole(await authenticateLimited("admin-write", request), await readJson(request)),
        ),
      ),
    },
  },
});
