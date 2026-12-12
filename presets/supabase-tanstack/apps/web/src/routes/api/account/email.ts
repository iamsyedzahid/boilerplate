import { createFileRoute } from "@tanstack/react-router";
import { changeEmail, emailBody } from "@/lib/server/account";
import { authenticateLimited } from "@/lib/server/rate-limit";
import { handle, json, parseOrInvalid, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/account/email")({
  server: {
    handlers: {
      POST: handle(async (request) => {
        const ctx = await authenticateLimited("email", request);
        return json(await changeEmail(ctx, parseOrInvalid(emailBody, await readJson(request))));
      }),
    },
  },
});
