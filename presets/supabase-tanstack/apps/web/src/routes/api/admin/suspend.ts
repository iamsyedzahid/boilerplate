import { createFileRoute } from "@tanstack/react-router";
import { setSuspended } from "@/lib/server/admin";
import { authenticateLimited } from "@/lib/server/rate-limit";
import { handle, json, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/admin/suspend")({
  server: {
    handlers: {
      POST: handle(async (request) =>
        json(
          await setSuspended(
            await authenticateLimited("admin-write", request),
            await readJson(request),
          ),
        ),
      ),
    },
  },
});
