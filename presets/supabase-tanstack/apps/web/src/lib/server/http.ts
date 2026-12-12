import type { z } from "zod";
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

/**
 * CSRF guard for every request that can change something. Browsers always send Origin (and
 * Sec-Fetch-Site) on cross-origin and same-origin POSTs, so a missing or foreign value is refused.
 * The host is compared rather than the full origin because TLS usually ends at a proxy in front of
 * this server, so the request URL can say http while the page said https.
 */
export function assertSameOrigin(request: Request) {
  if (request.method === "GET" || request.method === "HEAD") return;
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") throw new GuardError("forbidden");
  const origin = request.headers.get("origin");
  let host: string | undefined;
  try {
    host = origin ? new URL(origin).host : undefined;
  } catch {
    host = undefined;
  }
  if (!host || host !== new URL(request.url).host) throw new GuardError("forbidden");
}

/** Wraps a route handler so every throw becomes a safe JSON response and the cause is logged. */
export function handle(fn: (request: Request) => Promise<Response>) {
  return async ({ request }: { request: Request }) => {
    try {
      assertSameOrigin(request);
      return await fn(request);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

// Every JSON body here is a handful of short fields.
const MAX_JSON_BYTES = 16 * 1024;

/** Reads a JSON body; anything oversized or malformed is `invalid`. Check it with a strict schema. */
export async function readJson(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("content-length"));
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new GuardError("invalid");
  if (!Number.isFinite(length) || length <= 0 || length > MAX_JSON_BYTES)
    throw new GuardError("invalid");
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) throw new GuardError("invalid");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new GuardError("invalid");
  }
}

export function parseOrInvalid<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new GuardError("invalid");
  return parsed.data;
}

/** Query parameters as a plain object, for a strict schema to check. */
export function queryOf(request: Request) {
  return Object.fromEntries(new URL(request.url).searchParams);
}
