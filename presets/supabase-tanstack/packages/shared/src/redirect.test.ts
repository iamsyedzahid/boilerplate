import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./redirect";

describe("safeRedirectPath", () => {
  it("keeps same-site paths", () => {
    expect(safeRedirectPath("/admin")).toBe("/admin");
    expect(safeRedirectPath("/account?tab=1#x")).toBe("/account?tab=1#x");
  });
  it.each([
    "https://evil.test/",
    "//evil.test",
    "/\\evil.test",
    "\\\\evil.test",
    "/\tevil",
    "javascript:alert(1)",
    "evil.test",
    "",
    "/" + "a".repeat(3000),
  ])("falls back for %s", (value) => {
    expect(safeRedirectPath(value)).toBe("/account");
  });
  it("falls back for non-strings", () => {
    expect(safeRedirectPath(undefined)).toBe("/account");
    expect(safeRedirectPath(["/admin"])).toBe("/account");
  });
});
