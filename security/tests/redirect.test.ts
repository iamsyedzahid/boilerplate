import { describe, expect, it } from "vitest";
import { MAX_REDIRECT_LENGTH, safeRedirectPath } from "../src/redirect";

describe("safeRedirectPath", () => {
  it.each([
    ["/", "/"],
    ["/account", "/account"],
    ["/search?q=a&b=c#top", "/search?q=a&b=c#top"],
    ["/a/./b/../c", "/a/c"],
    ["/caf\u00e9", "/caf%C3%A9"],
    ["/a%20b", "/a%20b"],
  ])("keeps %j", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([
    ["absolute http", "http://evil.example"],
    ["absolute https", "https://evil.example/path"],
    ["protocol relative", "//evil.example"],
    ["triple slash", "///evil.example"],
    ["backslash", "/\\evil.example"],
    ["leading backslash", "\\\\evil.example"],
    ["mixed slashes", "\\/evil.example"],
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,<script>alert(1)</script>"],
    ["scheme with leading space", " javascript:alert(1)"],
    ["relative without slash", "account"],
    ["empty", ""],
    ["tab trick", "/\t/evil.example"],
    ["newline trick", "/\n/evil.example"],
    ["carriage return header injection", "/ok\r\nSet-Cookie: a=b"],
    ["NUL", "/\u0000/evil.example"],
    ["encoded double slash", "/%2F%2Fevil.example"],
    ["encoded second slash", "/%2fevil.example"],
    ["encoded backslash", "/%5Cevil.example"],
    ["double encoded slash", "/%252F%252Fevil.example"],
    ["triple encoded slash", "/%25252F%25252Fevil.example"],
    ["encoded CRLF", "/ok%0d%0aSet-Cookie:%20a=b"],
    ["encoded tab", "/%09/evil.example"],
    ["encoded NUL", "/%00"],
    ["malformed encoding", "/%E0%A4%A"],
    ["deep encoding", "/%2525252525252F"],
    ["fullwidth solidus", "/\uff0fevil.example"],
    ["fullwidth reverse solidus", "/\uff3cevil.example"],
    ["fraction slash", "/\u2044evil.example"],
    ["division slash", "/\u2215evil.example"],
    ["encoded fullwidth solidus", "/%EF%BC%8Fevil.example"],
    ["right-to-left override", "/\u202elpmaxe.live"],
    ["zero-width joiner", "/\u200d/evil.example"],
    ["line separator", "/\u2028/evil.example"],
    ["dot segment collapse", "/a/..//evil.example"],
    ["encoded dot segment collapse", "/a/%2e%2e//evil.example"],
    ["too long", `/${"a".repeat(MAX_REDIRECT_LENGTH)}`],
  ])("rejects %s", (_label, input) => {
    expect(safeRedirectPath(input, "/home")).toBe("/home");
  });

  it.each([null, undefined, 1, ["/a"], { toString: () => "/a" }])("rejects non-string %j", (input) => {
    expect(safeRedirectPath(input)).toBe("/");
  });

  it("never returns something a browser would resolve off-site", () => {
    const attempts = ["/%2F%2Fevil.example", "/\\evil.example", "/a/..//evil.example", "//evil.example", "/\t/evil.example"];
    for (const attempt of attempts) {
      const result = safeRedirectPath(attempt);
      expect(new URL(result, "https://app.example").origin).toBe("https://app.example");
    }
  });
});
