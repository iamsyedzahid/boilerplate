import { describe, expect, it } from "vitest";
import { isSvgDataUri, svgDataUri, svgMarkupFromClient } from "./qr";

describe("isSvgDataUri", () => {
  it("accepts the SVG data URIs Auth returns", () => {
    expect(isSvgDataUri("data:image/svg+xml;utf-8,<svg></svg>")).toBe(true);
    expect(isSvgDataUri("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(true);
  });
  it.each([
    "javascript:alert(1)",
    "https://example.test/qr.svg",
    "data:text/html,<script>alert(1)</script>",
    "data:image/png;base64,AAAA",
    " data:image/svg+xml,<svg/>",
    "data:image/svg+xml;utf-8," + "x".repeat(1_000_001),
  ])("refuses %s", (value) => {
    expect(isSvgDataUri(value)).toBe(false);
  });
  it("refuses non-strings", () => {
    expect(isSvgDataUri(undefined)).toBe(false);
    expect(isSvgDataUri({})).toBe(false);
  });
});

describe("svgDataUri", () => {
  it("base64-encodes markup into a URI isSvgDataUri accepts", () => {
    const uri = svgDataUri(`<svg fill="#000"><script>alert(1)</script></svg>`);
    expect(uri.startsWith("data:image/svg+xml;base64,")).toBe(true);
    expect(uri).not.toContain("<");
    expect(isSvgDataUri(uri)).toBe(true);
  });
  it("recovers the markup supabase-js wrapped", () => {
    expect(svgMarkupFromClient("data:image/svg+xml;utf-8,<svg a='1,2'/>")).toBe("<svg a='1,2'/>");
  });
});
