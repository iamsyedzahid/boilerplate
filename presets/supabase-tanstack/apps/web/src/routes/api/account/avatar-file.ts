import { createFileRoute } from "@tanstack/react-router";
import { avatarFile } from "@/lib/server/account";
import { handle } from "@/lib/server/http";

export const Route = createFileRoute("/api/account/avatar-file")({
  server: { handlers: { GET: handle(avatarFile) } },
});
