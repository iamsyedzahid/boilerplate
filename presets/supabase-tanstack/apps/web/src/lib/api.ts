import { ERROR_MESSAGES, isErrorCode, type ErrorCode } from "@app/shared/errors";
import { supabase } from "./supabase";

export class ApiError extends Error {
  constructor(readonly code: ErrorCode) {
    super(ERROR_MESSAGES[code]);
  }
}

/** Calls an /api route with the person's token and turns any failure into neutral words. */
export async function api<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError("unauthenticated");
  const response = await fetch(path, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (payload as { error?: unknown } | null)?.error;
    throw new ApiError(isErrorCode(code) ? code : "server_error");
  }
  return payload as T;
}
