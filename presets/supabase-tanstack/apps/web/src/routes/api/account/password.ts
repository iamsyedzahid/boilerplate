import { createFileRoute } from "@tanstack/react-router";
import { changePassword, passwordBody } from "@/lib/server/account";
import { authenticateLimited } from "@/lib/server/rate-limit";
import { handle, json, parseOrInvalid, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/account/password")({
  server: {
    handlers: {
      POST: handle(async (request) => {
        const ctx = await authenticateLimited("password", request);
        return json(
          await changePassword(ctx, parseOrInvalid(passwordBody, await readJson(request))),
        );
      }),
    },
  },
});
