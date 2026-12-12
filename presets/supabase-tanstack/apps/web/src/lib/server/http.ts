import { ERROR_MESSAGES, ERROR_STATUS, type ErrorCode } from "@app/shared/errors";

/** A failure safe to show: only its code and the shared neutral words leave the server. */
export class GuardError extends Error {
  constructor(readonly code: ErrorCode) {
    super(ERROR_MESSAGES[code]);
  }
}

// Private responses must never be cached by a browser, proxy or CDN.
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...PRIVATE_HEADERS },
  });
}

export function errorResponse(error: unknown) {
  if (error instanceof GuardError)
    return json({ error: error.code, message: error.message }, ERROR_STATUS[error.code]);
  console.error(error);
  return json({ error: "server_error", message: ERROR_MESSAGES.server_error }, 500);
}

/** Wraps a route handler so every throw becomes a safe JSON response and the cause is logged. */
export function handle(fn: (request: Request) => Promise<Response>) {
  return async ({ request }: { request: Request }) => {
    try {
      return await fn(request);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}
