import { createFileRoute } from "@tanstack/react-router";
import { setSuspended } from "@/lib/server/admin";
import { authenticate } from "@/lib/server/auth";
import { handle, json, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/admin/suspend")({
  server: {
    handlers: {
      POST: handle(async (request) =>
        json(await setSuspended(await authenticate(request), await readJson(request))),
      ),
    },
  },
});
