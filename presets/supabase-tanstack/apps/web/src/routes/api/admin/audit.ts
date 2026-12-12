import { createFileRoute } from "@tanstack/react-router";
import { listAudit } from "@/lib/server/admin";
import { authenticate } from "@/lib/server/auth";
import { handle, json, queryOf } from "@/lib/server/http";

export const Route = createFileRoute("/api/admin/audit")({
  server: {
    handlers: {
      GET: handle(async (request) =>
        json(await listAudit(await authenticate(request), queryOf(request))),
      ),
    },
  },
});
