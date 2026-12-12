import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "@/lib/safe-redirect";

describe("safeRedirectPath", () => {
  it.each(["/account", "/admin/users?q=a&cursor=b", "/account#devices"])("keeps same-origin path %j", (path) => {
    expect(safeRedirectPath(path)).toBe(path);
  });

  it.each([
    "https://evil.example.com/",
    "//evil.example.com",
    "/\\evil.example.com",
    "\\\\evil.example.com",
    "/\t/evil.example.com",
    "/\n/evil.example.com",
    "javascript:alert(1)",
    "account",
    "",
    "/" + "a".repeat(600),
    null,
    ["/account"],
  ])("falls back for open-redirect attempt %j", (raw) => {
    expect(safeRedirectPath(raw)).toBe("/account");
  });

  it("normalises dot segments without leaving the origin", () => {
    expect(safeRedirectPath("/a/../../b")).toBe("/b");
  });
});
