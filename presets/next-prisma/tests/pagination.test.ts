import { describe, expect, it } from "vitest";
import { afterCursor, decodeCursor, encodeCursor, toPage } from "@/lib/pagination";

const row = (n: number) => ({ id: `id-${n}`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, 60 - n)) });

describe("cursor encoding", () => {
  it("round-trips createdAt and id", () => {
    const cursor = { createdAt: new Date("2026-05-01T10:00:00.123Z"), id: "abc" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each(["", "not-base64!", Buffer.from("[1,2]").toString("base64url"), Buffer.from('["nope","x"]').toString("base64url"), Buffer.from('["2026-01-01T00:00:00Z",""]').toString("base64url")])(
    "rejects malformed cursor %j",
    (raw) => {
      expect(decodeCursor(raw)).toBeNull();
    },
  );
});

describe("afterCursor", () => {
  it("returns no filter on the first page", () => {
    expect(afterCursor(null)).toEqual({});
  });

  it("breaks createdAt ties on id so rows with equal timestamps are not skipped", () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    expect(afterCursor({ createdAt, id: "m" })).toEqual({
      OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: "m" } }],
    });
  });
});

describe("toPage", () => {
  it("returns a cursor for the last item only when an extra row exists", () => {
    const rows = [row(1), row(2), row(3)];
    const page = toPage(rows, 2);
    expect(page.items).toEqual([row(1), row(2)]);
    expect(decodeCursor(page.nextCursor)).toEqual(row(2));
  });

  it("returns no cursor on the last page", () => {
    expect(toPage([row(1), row(2)], 2).nextCursor).toBeNull();
    expect(toPage([], 2)).toEqual({ items: [], nextCursor: null });
  });
});
