import { describe, expect, it } from "vitest";
import { afterCursorFilter, decodeCursor, encodeCursor, toPage } from "./pagination";

const row = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  created_at: `2026-01-0${n}T00:00:00+00:00`,
});

describe("cursor", () => {
  it("round-trips", () => {
    expect(decodeCursor(encodeCursor(row(1)))).toEqual({
      createdAt: row(1).created_at,
      id: row(1).id,
    });
  });
  it("rejects tampered input", () => {
    expect(decodeCursor("not-base64!")).toBeNull();
    expect(decodeCursor(btoa(JSON.stringify({ createdAt: "x", id: "y" })))).toBeNull();
    expect(decodeCursor(btoa("null"))).toBeNull();
  });
  it("rejects extra keys, filter syntax and oversized input", () => {
    const base = { createdAt: row(1).created_at, id: row(1).id };
    expect(decodeCursor(btoa(JSON.stringify({ ...base, extra: 1 })))).toBeNull();
    expect(
      decodeCursor(btoa(JSON.stringify({ ...base, id: `${base.id}),or(id.gt.0` }))),
    ).toBeNull();
    expect(decodeCursor(encodeCursor(row(1)) + "A".repeat(300))).toBeNull();
  });
  it("builds a strict keyset filter", () => {
    const cursor = decodeCursor(encodeCursor(row(2)));
    expect(cursor && afterCursorFilter(cursor)).toBe(
      `created_at.lt."${row(2).created_at}",and(created_at.eq."${row(2).created_at}",id.lt.${row(2).id})`,
    );
  });
});

describe("toPage", () => {
  it("returns a cursor only when an extra row exists", () => {
    expect(toPage([row(3), row(2), row(1)], 2)).toEqual({
      items: [row(3), row(2)],
      nextCursor: encodeCursor(row(2)),
    });
    expect(toPage([row(1)], 2).nextCursor).toBeNull();
  });
});
