import { z } from "zod";

/** Hard cap for any list page, so one request can never scan an unbounded range. */
export const PAGE_LIMIT = 50;

const cursorSchema = z.strictObject({ createdAt: z.iso.datetime({ offset: true }), id: z.uuid() });
// An encoded cursor is about 120 characters; anything far longer is refused before decoding.
const MAX_CURSOR_LENGTH = 256;
export type Cursor = z.infer<typeof cursorSchema>;

export function encodeCursor(row: { created_at: string; id: string }) {
  return btoa(JSON.stringify({ createdAt: row.created_at, id: row.id }));
}

/** Returns null for a missing or tampered cursor; callers treat that as the first page or `invalid`. */
export function decodeCursor(value: string | null | undefined): Cursor | null {
  if (!value || value.length > MAX_CURSOR_LENGTH) return null;
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(atob(value)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * PostgREST `or` filter for rows strictly after the cursor in (created_at desc, id desc) order.
 * Values are quoted because timestamps contain characters PostgREST treats as syntax.
 */
export function afterCursorFilter(cursor: Cursor) {
  return `created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`;
}

/** Fetch limit + 1 rows; the extra row only tells whether another page exists. */
export function toPage<T extends { created_at: string; id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > limit && last ? encodeCursor(last) : null };
}
