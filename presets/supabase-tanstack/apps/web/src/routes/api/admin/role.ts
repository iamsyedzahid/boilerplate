import { createFileRoute } from "@tanstack/react-router";
import { setRole } from "@/lib/server/admin";
import { authenticate } from "@/lib/server/auth";
import { handle, json, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/admin/role")({
  server: {
    handlers: {
      POST: handle(async (request) =>
        json(await setRole(await authenticate(request), await readJson(request))),
      ),
    },
  },
});
