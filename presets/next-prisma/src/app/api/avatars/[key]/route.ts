import "server-only";
import { getSession } from "@/server/guards";
import { avatarKeySchema, readAvatar } from "@/server/uploads";

// Files are served only through this route, never from a static folder, so
// every response carries the type and headers below whatever the bytes are.
const fileHeaders = {
  "Content-Type": "image/webp",
  "X-Content-Type-Options": "nosniff",
  "Content-Disposition": 'inline; filename="avatar.webp"',
  // Opened directly, the file gets no script, plugin or same-origin rights.
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
  // A new upload gets a new key, so a stored key's bytes never change.
  "Cache-Control": "private, max-age=86400, immutable",
};

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }): Promise<Response> {
  // Avatars are visible to signed-in people only.
  if (!(await getSession())) return new Response(null, { status: 401 });
  const key = avatarKeySchema.safeParse((await params).key);
  if (!key.success) return new Response(null, { status: 404 });
  const image = await readAvatar(key.data);
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image), { headers: fileHeaders });
}
