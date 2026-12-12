import { z } from "zod";
import { parseJsonWithoutPollution } from "./input";

// Keyset pagination on (created_at desc, id desc). OFFSET scans every skipped
// row, while a keyset cursor seeks straight to the next page through the index.

export interface Cursor {
  createdAt: Date;
  id: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify([cursor.createdAt.toISOString(), cursor.id])).toString("base64url");
}

const MAX_CURSOR_LENGTH = 200;

// Ids are cuids here; the pattern also admits uuids so the module lifts as is.
const cursorShape = z.tuple([z.iso.datetime(), z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)]);

// Cursors arrive from the query string, so anything malformed restarts at page one.
export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw || raw.length > MAX_CURSOR_LENGTH) return null;
  try {
    const parsed = cursorShape.safeParse(parseJsonWithoutPollution(Buffer.from(raw, "base64url").toString("utf8")));
    if (!parsed.success) return null;
    const [iso, id] = parsed.data;
    return { createdAt: new Date(iso), id };
  } catch {
    return null;
  }
}

// Rows strictly after the cursor in (created_at desc, id desc) order.
export function afterCursor(cursor: Cursor | null) {
  if (!cursor) return {};
  return {
    OR: [
      { createdAt: { lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, id: { lt: cursor.id } },
    ],
  };
}

export const keysetOrder = [{ createdAt: "desc" as const }, { id: "desc" as const }];

// Callers fetch pageSize + 1 rows; the extra row only proves a next page exists.
export function toPage<T extends Cursor>(rows: T[], pageSize: number): Page<T> {
  const items = rows.slice(0, pageSize);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > pageSize && last ? encodeCursor(last) : null,
  };
}
