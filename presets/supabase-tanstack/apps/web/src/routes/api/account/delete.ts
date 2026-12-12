import { createFileRoute } from "@tanstack/react-router";
import { deleteAccount } from "@/lib/server/account";
import { authenticate } from "@/lib/server/auth";
import { handle, json, readJson } from "@/lib/server/http";

export const Route = createFileRoute("/api/account/delete")({
  server: {
    handlers: {
      POST: handle(async (request) =>
        json(await deleteAccount(await authenticate(request), await readJson(request))),
      ),
    },
  },
});
