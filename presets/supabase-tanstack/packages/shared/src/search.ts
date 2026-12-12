import { z } from "zod";

/**
 * Search text for an ILIKE filter. `*` is refused because PostgREST turns it into a wildcard and it
 * cannot be escaped there.
 */
export const searchSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^*]*$/, "Search can't contain *.");

/** Escapes ILIKE wildcards so typed text matches literally (Postgres' default escape is `\`). */
export function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, (match) => `\\${match}`);
}
