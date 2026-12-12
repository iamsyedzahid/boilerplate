import "server-only";

// One JSON line per failure so log shippers can index scope and cause.
export function logServerError(scope: string, error: unknown, context: Record<string, unknown> = {}): void {
  const cause = error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : { value: String(error) };
  console.error(JSON.stringify({ level: "error", scope, ...context, cause, at: new Date().toISOString() }));
}
