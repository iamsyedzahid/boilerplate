import { createFileRoute } from "@tanstack/react-router";
import { listUsers } from "@/lib/server/admin";
import { authenticate } from "@/lib/server/auth";
import { handle, json, queryOf } from "@/lib/server/http";

export const Route = createFileRoute("/api/admin/users")({
  server: {
    handlers: {
      GET: handle(async (request) =>
        json(await listUsers(await authenticate(request), queryOf(request))),
      ),
    },
  },
});
