import { describe, expect, it } from "vitest";
import { z } from "zod";
import { boundedInt, boundedText, emailAddress, formToObject, isPollutionKey, parseForm, parseJsonSafe, parseJsonWith } from "../src/input";

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

describe("boundedText", () => {
  const name = boundedText(10, { min: 1 });

  it("trims and NFC-normalises", () => {
    expect(name.parse("  Jose\u0301 ")).toBe("Jos\u00e9");
  });

  it.each([
    ["too long", "a".repeat(11)],
    ["empty after trim", "   "],
    ["NUL", "a\u0000b"],
    ["newline in single line", "a\nb"],
    ["right-to-left override", "abc\u202egnp"],
    ["zero-width space", "ad\u200bmin"],
    ["line separator", "a\u2028b"],
    ["DEL", "a\u007fb"],
    ["C1 control", "a\u0085b"],
    ["huge input", "a".repeat(100_000)],
  ])("rejects %s", (_label, value) => {
    expect(name.safeParse(value).success).toBe(false);
  });

  it("rejects non-strings", () => {
    expect(name.safeParse(42).success).toBe(false);
    expect(name.safeParse(["a"]).success).toBe(false);
  });

  it("allows newlines and tabs in multi-line text and normalises CRLF", () => {
    const body = boundedText(50, { multiline: true });
    expect(body.parse("line one\r\nline\ttwo\rthree")).toBe("line one\nline\ttwo\nthree");
    expect(body.safeParse("bad\u0007bell").success).toBe(false);
    expect(body.safeParse("bad\u202eorder").success).toBe(false);
  });

  it("counts length after trimming", () => {
    expect(name.parse(`  ${"a".repeat(10)}  `)).toBe("a".repeat(10));
  });
});

describe("emailAddress", () => {
  it("lower-cases and trims", () => {
    expect(emailAddress.parse(" Person@Example.COM ")).toBe("person@example.com");
  });

  it.each(["not-an-email", `${"a".repeat(250)}@example.com`, "a@b@example.com", "person@example.com\r\nBcc: x@example.com"])(
    "rejects %s",
    (value) => {
      expect(emailAddress.safeParse(value).success).toBe(false);
    },
  );
});

describe("boundedInt", () => {
  const page = boundedInt(1, 100);

  it("parses plain integers", () => {
    expect(page.parse("42")).toBe(42);
    expect(boundedInt(-5, 5).parse("-5")).toBe(-5);
  });

  it.each(["0", "101", "1e2", "0x10", "1.5", " 5", "", "Infinity", "NaN", "9".repeat(40)])("rejects %j", (value) => {
    expect(page.safeParse(value).success).toBe(false);
  });
});

describe("parseJsonSafe", () => {
  it("parses ordinary JSON", () => {
    expect(parseJsonSafe('{"a":[1,{"b":"c"}]}')).toEqual({ a: [1, { b: "c" }] });
  });

  it.each([
    '{"__proto__":{"admin":true}}',
    '{"a":{"b":{"__proto__":{"admin":true}}}}',
    '[{"constructor":{"prototype":{"admin":true}}}]',
    '{"prototype":1}',
    '{"\\u005f\\u005fproto\\u005f\\u005f":{"admin":true}}',
  ])("rejects polluting payload %s", (text) => {
    expect(() => parseJsonSafe(text)).toThrow(SyntaxError);
    expect(({} as Record<string, unknown>)["admin"]).toBeUndefined();
  });

  it("rejects input over the length limit", () => {
    expect(() => parseJsonSafe(`"${"a".repeat(20)}"`, { maxLength: 10 })).toThrow(/too long/);
  });

  it("rejects malformed JSON", () => {
    expect(() => parseJsonSafe("{a:1}")).toThrow(SyntaxError);
  });
});

describe("parseJsonWith", () => {
  const schema = z.strictObject({ name: z.string().max(5) });

  it("returns typed data", () => {
    expect(parseJsonWith(schema, '{"name":"ok"}')).toEqual({ name: "ok" });
  });

  it.each(['{"name":"ok","extra":1}', '{"__proto__":{},"name":"ok"}', "nope", '{"name":"toolong"}'])("returns null for %s", (text) => {
    expect(parseJsonWith(schema, text)).toBeNull();
  });
});

describe("form parsing", () => {
  const schema = z.strictObject({ title: boundedText(20, { min: 1 }) });

  it("parses one value per field into a prototype-less object", () => {
    const fields = formToObject(form([["title", "Hello"]]));
    expect(fields).not.toBeNull();
    expect(Object.getPrototypeOf(fields)).toBeNull();
    expect(parseForm(schema, form([["title", " Hello "]]))).toEqual({ title: "Hello" });
  });

  it("refuses repeated keys", () => {
    expect(parseForm(schema, form([["title", "a"], ["title", "b"]]))).toBeNull();
  });

  it.each(["__proto__", "constructor", "prototype"])("refuses %s", (key) => {
    expect(formToObject(form([[key, "x"]]))).toBeNull();
    expect(isPollutionKey(key)).toBe(true);
  });

  it("refuses unknown fields through a strict schema", () => {
    expect(parseForm(schema, form([["title", "a"], ["role", "admin"]]))).toBeNull();
  });

  it("skips only the configured framework prefixes", () => {
    const data = form([["$ACTION_ID_abc", ""], ["title", "a"]]);
    expect(parseForm(schema, data)).toBeNull();
    expect(parseForm(schema, data, { ignoreKeyPrefixes: ["$ACTION"] })).toEqual({ title: "a" });
  });

  it("refuses a file where text is expected", () => {
    const data = new FormData();
    data.append("title", new Blob(["x"]), "x.txt");
    expect(parseForm(schema, data)).toBeNull();
  });
});
