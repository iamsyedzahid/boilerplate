import { createFileRoute } from "@tanstack/react-router";
import { avatarUrl, setAvatar } from "@/lib/server/account";
import { authenticate } from "@/lib/server/auth";
import { handle, json } from "@/lib/server/http";
import { authenticateLimited } from "@/lib/server/rate-limit";

export const Route = createFileRoute("/api/account/avatar")({
  server: {
    handlers: {
      GET: handle(async (request) => json(await avatarUrl(await authenticate(request)))),
      POST: handle(async (request) =>
        json(await setAvatar(await authenticateLimited("avatar", request), request)),
      ),
    },
  },
});
