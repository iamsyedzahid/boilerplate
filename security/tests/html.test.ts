import { describe, expect, it } from "vitest";
import { attrUrl, escapeHtml, html, isSafeHtml, safeUrl } from "../src/html";

describe("escapeHtml", () => {
  it("escapes every markup character", () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&\`</a>`)).toBe("&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&#96;&lt;/a&gt;");
  });

  it("does not double-unescape existing entities", () => {
    expect(escapeHtml("&lt;script&gt;")).toBe("&amp;lt;script&amp;gt;");
  });

  it("leaves non-markup text alone", () => {
    expect(escapeHtml("caf\u00e9 \u{1F600}")).toBe("caf\u00e9 \u{1F600}");
  });
});

describe("safeUrl", () => {
  it.each([
    ["https://example.com/a?b=c", "https://example.com/a?b=c"],
    ["http://example.com", "http://example.com/"],
    ["mailto:person@example.com", "mailto:person@example.com"],
    ["HTTPS://EXAMPLE.COM", "https://example.com/"],
  ])("allows %j", (input, expected) => {
    expect(safeUrl(input)).toBe(expected);
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    " javascript:alert(1)",
    "\u0000javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.com",
    "/relative/path",
    "//example.com",
    "https://bank.example@evil.example",
    "https://user:pass@example.com",
    "not a url",
    `https://example.com/${"a".repeat(3000)}`,
  ])("refuses %j", (input) => {
    expect(safeUrl(input)).toBeNull();
  });
});

describe("html tagged template", () => {
  it("escapes every interpolated string", () => {
    const name = `<img src=x onerror=alert(1)>`;
    expect(html`<p>Hello ${name}</p>`.value).toBe("<p>Hello &lt;img src=x onerror=alert(1)&gt;</p>");
  });

  it("escapes quotes so attribute values cannot break out", () => {
    const title = `" onmouseover="alert(1)`;
    expect(html`<p title="${title}">x</p>`.value).toBe('<p title="&quot; onmouseover=&quot;alert(1)">x</p>');
  });

  it("composes nested templates without double escaping", () => {
    const item = (text: string) => html`<li>${text}</li>`;
    expect(html`<ul>${["a<", "b&"].map(item)}</ul>`.value).toBe("<ul><li>a&lt;</li><li>b&amp;</li></ul>");
  });

  it("renders numbers and drops null, undefined and booleans", () => {
    expect(html`${1}${null}${undefined}${false}${true}${0}`.value).toBe("10");
  });

  it("does not trust look-alike objects", () => {
    const fake = { value: "<script>", toString: () => "<script>" } as unknown as string;
    expect(html`${fake}`.value).toBe("&lt;script&gt;");
    expect(isSafeHtml(fake)).toBe(false);
  });

  it("stringifies to its markup", () => {
    expect(String(html`<b>${"x"}</b>`)).toBe("<b>x</b>");
  });
});

describe("attrUrl", () => {
  it("escapes an allowed URL for an attribute", () => {
    expect(html`<a href="${attrUrl('https://example.com/?a=1&b="2"')}">x</a>`.value).toBe(
      '<a href="https://example.com/?a=1&amp;b=%222%22">x</a>',
    );
  });

  it.each(["javascript:alert(1)", "data:text/html,x", "/relative"])("throws for %j", (url) => {
    expect(() => attrUrl(url)).toThrow(RangeError);
  });
});
