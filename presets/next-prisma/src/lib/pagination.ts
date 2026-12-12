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

// Cursors arrive from the query string, so anything malformed restarts at page one.
export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [iso, id] = parsed;
    if (typeof iso !== "string" || typeof id !== "string" || id.length === 0) return null;
    const createdAt = new Date(iso);
    if (Number.isNaN(createdAt.getTime())) return null;
    return { createdAt, id };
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
