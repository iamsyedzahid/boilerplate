import { describe, expect, it } from "vitest";
import { actionEmail, escapeHtml } from "@/server/email-templates";

const payload = `<script>alert("x")</script><img src=x onerror=alert(1)>`;

describe("actionEmail", () => {
  it("escapes every interpolated value in the HTML body", () => {
    const { html } = actionEmail({
      subject: "Verify your email",
      recipientName: payload,
      intro: `Intro ${payload}`,
      actionLabel: `Label ${payload}`,
      url: `https://app.example.com/verify?token="><script>alert(1)</script>`,
    });
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toMatch(/"><script/);
    expect(html).toContain("&lt;script&gt;");
  });

  it("refuses non-web links", () => {
    expect(() =>
      actionEmail({ subject: "s", recipientName: "n", intro: "i", actionLabel: "a", url: "javascript:alert(1)" }),
    ).toThrow();
  });
});

describe("escapeHtml", () => {
  it("escapes the five HTML-significant characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});
