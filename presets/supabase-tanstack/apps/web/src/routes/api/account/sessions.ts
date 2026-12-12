import { createFileRoute } from "@tanstack/react-router";
import { endSessions } from "@/lib/server/account";
import { authenticate } from "@/lib/server/auth";
import { handle, json, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/account/sessions")({
  server: {
    handlers: {
      POST: handle(async (request) =>
        json(await endSessions(await authenticate(request), await readJson(request))),
      ),
    },
  },
});
