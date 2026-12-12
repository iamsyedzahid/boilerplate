import { readServerEnv, type ServerEnv } from "@app/shared/server-env";

let cached: ServerEnv | undefined;

/** Validated on first use rather than at import, so the build runs without production secrets. */
export function serverEnv() {
  cached ??= readServerEnv(process.env);
  return cached;
}
