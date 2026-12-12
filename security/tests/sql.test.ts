import { describe, expect, it } from "vitest";
import { allowlisted, allowlistedFragment, containsPattern, escapeLike, prefixPattern, quoteIdentifier } from "../src/sql";

describe("escapeLike", () => {
  it.each([
    ["100%", "100\\%"],
    ["a_b", "a\\_b"],
    ["back\\slash", "back\\\\slash"],
    ["%_%\\", "\\%\\_\\%\\\\"],
    ["plain", "plain"],
    ["", ""],
    ["caf\u00e9 \u{1F600}", "caf\u00e9 \u{1F600}"],
  ])("escapes %j", (input, expected) => {
    expect(escapeLike(input)).toBe(expected);
  });

  it("supports a custom escape character", () => {
    expect(escapeLike("a!b%", "!")).toBe("a!!b!%");
  });

  it.each(["", "ab", "%", "_"])("refuses escape character %j", (escapeChar) => {
    expect(() => escapeLike("x", escapeChar)).toThrow(RangeError);
  });

  it("builds contains and prefix patterns", () => {
    expect(containsPattern("50%")).toBe("%50\\%%");
    expect(prefixPattern("a_")).toBe("a\\_%");
  });

  it("matches the value literally under LIKE semantics", () => {
    // A tiny LIKE evaluator with backslash escapes, to prove the pattern only matches the literal.
    function like(text: string, pattern: string): boolean {
      let regex = "";
      for (let i = 0; i < pattern.length; i += 1) {
        const char = pattern[i] as string;
        if (char === "\\") regex += (pattern[++i] ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        else if (char === "%") regex += "[\\s\\S]*";
        else if (char === "_") regex += "[\\s\\S]";
        else regex += char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }
      return new RegExp(`^${regex}$`).test(text);
    }
    expect(like("anything", containsPattern("%"))).toBe(false);
    expect(like("100% sure", containsPattern("%"))).toBe(true);
    expect(like("aXb", escapeLike("a_b"))).toBe(false);
    expect(like("a_b", escapeLike("a_b"))).toBe(true);
  });
});

describe("allowlisted", () => {
  const columns = ["created_at", "title"] as const;

  it("returns allowed values", () => {
    expect(allowlisted("title", columns)).toBe("title");
  });

  it.each(["TITLE", "title; drop table users", "title ", "", null, undefined, 1, ["title"], { toString: () => "title" }])("refuses %j", (value) => {
    expect(allowlisted(value, columns)).toBeNull();
  });
});

describe("allowlistedFragment", () => {
  const sorts = { newest: "created_at desc, id desc", oldest: "created_at asc, id asc" };

  it("maps keys to fixed fragments", () => {
    expect(allowlistedFragment("newest", sorts)).toBe("created_at desc, id desc");
  });

  it.each(["toString", "__proto__", "constructor", "hasOwnProperty", "created_at desc"])("refuses %j", (value) => {
    expect(allowlistedFragment(value, sorts)).toBeNull();
  });
});

describe("quoteIdentifier", () => {
  it("quotes snake_case identifiers", () => {
    expect(quoteIdentifier("user")).toBe('"user"');
  });

  it.each(['a"b', "Users", "1col", "a-b", "a b", "", "a".repeat(64), "na\u00efve", "x;drop"])("refuses %j", (name) => {
    expect(() => quoteIdentifier(name)).toThrow(RangeError);
  });
});
