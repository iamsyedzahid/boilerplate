import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("./supabase", () => ({ serviceClient: () => ({ rpc }) }));

const { clientAddress, rateLimit, rateLimitKey, RATE_LIMITS } = await import("./rate-limit");

beforeEach(() => rpc.mockReset());

describe("rateLimit", () => {
  it("passes while the database says the window has room", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    await expect(rateLimit("email", { userId: "u1" })).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("rate_limit_hit", {
      _key: "email:user:u1",
      _limit: RATE_LIMITS.email.limit,
      _window_seconds: RATE_LIMITS.email.windowSeconds,
    });
  });

  it("refuses with rate_limited (429, neutral words) once over", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    await expect(rateLimit("avatar", { userId: "u1" })).rejects.toMatchObject({
      code: "rate_limited",
      message: "Too many attempts. Wait a moment and try again.",
    });
  });

  it("gives an address a looser limit than a person", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    await rateLimit("delete", { ip: "203.0.113.9" });
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({
      _key: "delete:ip:203.0.113.9",
      _limit: RATE_LIMITS.delete.limit * 5,
    });
  });

  it("fails closed when the database errors", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("down") });
    await expect(rateLimit("mfa", { userId: "u1" })).rejects.toThrow("down");
  });
});

describe("keys and addresses", () => {
  it("separate actions and people", () => {
    expect(rateLimitKey("email", { userId: "a" })).not.toBe(
      rateLimitKey("password", { userId: "a" }),
    );
  });
  it("read the first forwarded address and cap its length", () => {
    const req = (value: string) =>
      new Request("http://app.test", { headers: { "x-forwarded-for": value } });
    expect(clientAddress(req("203.0.113.9, 10.0.0.1"))).toBe("203.0.113.9");
    expect(clientAddress(req("x".repeat(100)))).toBe("unknown");
    expect(clientAddress(new Request("http://app.test"))).toBe("unknown");
  });
});
