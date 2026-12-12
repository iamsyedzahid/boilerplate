import { createFileRoute } from "@tanstack/react-router";
import { deleteAccount, deleteBody } from "@/lib/server/account";
import { authenticateLimited } from "@/lib/server/rate-limit";
import { handle, json, parseOrInvalid, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/account/delete")({
  server: {
    handlers: {
      POST: handle(async (request) => {
        const ctx = await authenticateLimited("delete", request);
        parseOrInvalid(deleteBody, await readJson(request));
        return json(await deleteAccount(ctx));
      }),
    },
  },
});
