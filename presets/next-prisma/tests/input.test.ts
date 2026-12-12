import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formToObject, parseForm, parseJsonWithoutPollution } from "@/lib/input";
import { decodeCursor } from "@/lib/pagination";

const schema = z.strictObject({ role: z.enum(["user", "admin"]), note: z.string().trim().max(5) });

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

describe("parseForm", () => {
  it("returns trimmed, typed values", () => {
    expect(parseForm(schema, form([["role", "admin"], ["note", "  hi  "]]))).toEqual({ role: "admin", note: "hi" });
  });

  it.each([
    ["an unknown field", [["role", "user"], ["note", "x"], ["extra", "1"]]],
    ["a value outside the enum", [["role", "owner"], ["note", "x"]]],
    ["an over-long value", [["role", "user"], ["note", "abcdefgh"]]],
    ["a repeated field", [["role", "user"], ["role", "admin"], ["note", "x"]]],
    ["a __proto__ field", [["role", "user"], ["note", "x"], ["__proto__", "polluted"]]],
    ["a constructor field", [["role", "user"], ["note", "x"], ["constructor", "polluted"]]],
  ] as const)("rejects %s", (_label, entries) => {
    expect(parseForm(schema, form(entries.map(([k, v]) => [k, v])))).toBeNull();
  });

  it("ignores Next.js action fields", () => {
    expect(formToObject(form([["$ACTION_ID_abc", ""], ["role", "user"]]))).toEqual({ role: "user" });
  });

  it("never touches Object.prototype", () => {
    parseForm(schema, form([["__proto__", "polluted"]]));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("parseJsonWithoutPollution", () => {
  it("parses ordinary JSON", () => {
    expect(parseJsonWithoutPollution('{"a":[1,"b"]}')).toEqual({ a: [1, "b"] });
  });

  it.each(['{"__proto__":{"admin":true}}', '{"a":{"constructor":{"prototype":{}}}}'])("rejects %s", (text) => {
    expect(() => parseJsonWithoutPollution(text)).toThrow();
  });
});

describe("decodeCursor validation", () => {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

  it.each([
    ["an id with SQL-like characters", ["2026-01-01T00:00:00.000Z", "x' OR 1=1 --"]],
    ["a non-ISO date", ["January 1", "abc"]],
    ["extra elements", ["2026-01-01T00:00:00.000Z", "abc", "more"]],
  ])("rejects %s", (_label, value) => {
    expect(decodeCursor(encode(value))).toBeNull();
  });

  it("rejects a __proto__ key", () => {
    expect(decodeCursor(Buffer.from('{"__proto__":["2026-01-01T00:00:00.000Z","abc"]}').toString("base64url"))).toBeNull();
  });

  it("rejects an oversized cursor before decoding", () => {
    expect(decodeCursor("A".repeat(201))).toBeNull();
  });
});
