import { createFileRoute } from "@tanstack/react-router";
import { endSessions, sessionsBody } from "@/lib/server/account";
import { authenticateLimited } from "@/lib/server/rate-limit";
import { handle, json, parseOrInvalid, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/account/sessions")({
  server: {
    handlers: {
      POST: handle(async (request) => {
        const ctx = await authenticateLimited("sessions", request);
        return json(await endSessions(ctx, parseOrInvalid(sessionsBody, await readJson(request))));
      }),
    },
  },
});
