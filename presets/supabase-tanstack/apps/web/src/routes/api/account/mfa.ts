import { createFileRoute } from "@tanstack/react-router";
import { changeTwoStep, mfaBody } from "@/lib/server/account";
import { authenticateLimited } from "@/lib/server/rate-limit";
import { handle, json, parseOrInvalid, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/account/mfa")({
  server: {
    handlers: {
      POST: handle(async (request) => {
        const ctx = await authenticateLimited("mfa", request);
        return json(await changeTwoStep(ctx, parseOrInvalid(mfaBody, await readJson(request))));
      }),
    },
  },
});
