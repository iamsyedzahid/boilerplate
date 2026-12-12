import { describe, expect, it } from "vitest";
import { assertSameOrigin, readJson } from "./http";

const post = (headers: Record<string, string>, body = "{}") =>
  new Request("http://app.test/api/account/delete", { method: "POST", headers, body });

describe("assertSameOrigin", () => {
  it("lets same-origin mutations through", () => {
    expect(() =>
      assertSameOrigin(post({ origin: "https://app.test", "sec-fetch-site": "same-origin" })),
    ).not.toThrow();
  });
  it.each([
    ["a foreign Origin", { origin: "https://evil.test" }],
    ["a cross-site fetch", { origin: "https://app.test", "sec-fetch-site": "cross-site" }],
    ["no Origin at all", {}],
    ["a malformed Origin", { origin: "null" }],
  ])("refuses %s", (_name, headers) => {
    expect(() => assertSameOrigin(post(headers))).toThrow(
      expect.objectContaining({ code: "forbidden" }),
    );
  });
  it("does not check reads", () => {
    expect(() => assertSameOrigin(new Request("http://app.test/api/admin/users"))).not.toThrow();
  });
});

describe("readJson", () => {
  const json = (body: string, type = "application/json") =>
    new Request("http://app.test/x", {
      method: "POST",
      headers: { "content-type": type, "content-length": String(body.length) },
      body,
    });

  it("parses a small JSON body", async () => {
    expect(await readJson(json(`{"a":1}`))).toEqual({ a: 1 });
  });
  it.each([
    ["malformed JSON", json("{")],
    ["another content type", json("{}", "text/plain")],
    ["an oversized body", json(JSON.stringify({ a: "x".repeat(20_000) }))],
  ])("refuses %s", async (_name, request) => {
    await expect(readJson(request)).rejects.toMatchObject({ code: "invalid" });
  });
});
