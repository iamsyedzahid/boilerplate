import { describe, expect, it } from "vitest";
import { memoryRateLimiter, postgresRateLimiter, postgresRateLimitQuery, postgresRateLimitSchema, type RateLimitRow } from "../src/ratelimit";

function clock(start = 1_000_000) {
  let time = start;
  return { now: () => time, advance: (ms: number) => (time += ms) };
}

describe("memoryRateLimiter", () => {
  it("allows up to the limit, then refuses with a retry time", async () => {
    const time = clock();
    const limiter = memoryRateLimiter({ limit: 3, windowMs: 60_000, now: time.now });
    expect((await limiter.hit("ip:1")).remaining).toBe(2);
    await limiter.hit("ip:1");
    expect(await limiter.hit("ip:1")).toEqual({ allowed: true, remaining: 0, retryAfterMs: 0 });
    time.advance(10_000);
    expect(await limiter.hit("ip:1")).toEqual({ allowed: false, remaining: 0, retryAfterMs: 50_000 });
  });

  it("slides: old hits expire one by one", async () => {
    const time = clock();
    const limiter = memoryRateLimiter({ limit: 2, windowMs: 10_000, now: time.now });
    await limiter.hit("k");
    time.advance(5_000);
    await limiter.hit("k");
    expect((await limiter.hit("k")).allowed).toBe(false);
    time.advance(5_001);
    expect((await limiter.hit("k")).allowed).toBe(true);
    expect((await limiter.hit("k")).allowed).toBe(false);
  });

  it("does not let refused hits extend the block", async () => {
    const time = clock();
    const limiter = memoryRateLimiter({ limit: 1, windowMs: 10_000, now: time.now });
    await limiter.hit("k");
    for (let i = 0; i < 5; i += 1) {
      time.advance(1_000);
      await limiter.hit("k");
    }
    time.advance(5_000);
    expect((await limiter.hit("k")).allowed).toBe(true);
  });

  it("keeps keys independent", async () => {
    const limiter = memoryRateLimiter({ limit: 1, windowMs: 1_000 });
    expect((await limiter.hit("a")).allowed).toBe(true);
    expect((await limiter.hit("b")).allowed).toBe(true);
    expect((await limiter.hit("a")).allowed).toBe(false);
  });

  it("bounds memory by evicting the least recently used key", async () => {
    const limiter = memoryRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
    await limiter.hit("a");
    await limiter.hit("b");
    await limiter.hit("a");
    await limiter.hit("c");
    expect((await limiter.hit("a")).allowed).toBe(false);
    expect((await limiter.hit("b")).allowed).toBe(true);
  });

  it("treats prototype-like keys as plain keys", async () => {
    const limiter = memoryRateLimiter({ limit: 1, windowMs: 1_000 });
    expect((await limiter.hit("__proto__")).allowed).toBe(true);
    expect((await limiter.hit("__proto__")).allowed).toBe(false);
    expect((await limiter.hit("constructor")).allowed).toBe(true);
  });

  it.each(["", "k".repeat(257)])("refuses key of length %#", async (key) => {
    const limiter = memoryRateLimiter({ limit: 1, windowMs: 1_000 });
    await expect(limiter.hit(key)).rejects.toThrow(RangeError);
  });

  it.each([
    { limit: 0, windowMs: 1_000 },
    { limit: 1.5, windowMs: 1_000 },
    { limit: 1, windowMs: 10 },
    { limit: Number.NaN, windowMs: 1_000 },
  ])("refuses rule %j", (rule) => {
    expect(() => memoryRateLimiter(rule)).toThrow(RangeError);
  });
});

describe("postgresRateLimiter", () => {
  function fake(row: RateLimitRow | undefined) {
    const calls: { text: string; values: readonly unknown[] }[] = [];
    const run = async (text: string, values: readonly unknown[]) => {
      calls.push({ text, values });
      return row ? [row] : [];
    };
    return { calls, run };
  }

  it("binds the key and window as parameters, never in the SQL text", async () => {
    const db = fake({ current_hits: 1, previous_hits: 0, elapsed_seconds: 0 });
    const key = "ip:1'; drop table rate_limit_hits; --";
    await postgresRateLimiter(db.run, { limit: 5, windowMs: 60_000 }).hit(key);
    expect(db.calls[0]?.values).toEqual([key, 60]);
    expect(db.calls[0]?.text).toBe(postgresRateLimitQuery);
    expect(db.calls[0]?.text).not.toContain(key);
  });

  it("weights the previous bucket by how much of it still overlaps", async () => {
    const half = fake({ current_hits: "3", previous_hits: "10", elapsed_seconds: "30" });
    expect(await postgresRateLimiter(half.run, { limit: 10, windowMs: 60_000 }).hit("k")).toEqual({ allowed: true, remaining: 2, retryAfterMs: 0 });
    const over = fake({ current_hits: 6, previous_hits: 10, elapsed_seconds: 30 });
    const result = await postgresRateLimiter(over.run, { limit: 10, windowMs: 60_000 }).hit("k");
    expect(result.allowed).toBe(false);
    expect(result.retryAfterMs).toBe(6_000);
  });

  it("refuses when the current bucket alone is over the limit", async () => {
    const db = fake({ current_hits: 11, previous_hits: 0, elapsed_seconds: 20 });
    expect(await postgresRateLimiter(db.run, { limit: 10, windowMs: 60_000 }).hit("k")).toEqual({ allowed: false, remaining: 0, retryAfterMs: 40_000 });
  });

  it("throws rather than allowing when the query returns nothing", async () => {
    await expect(postgresRateLimiter(fake(undefined).run, { limit: 1, windowMs: 1_000 }).hit("k")).rejects.toThrow(/no row/);
  });

  it("ships an atomic upsert schema with a cleanup index", () => {
    expect(postgresRateLimitSchema).toContain("primary key (key, window_start)");
    expect(postgresRateLimitSchema).toContain("rate_limit_hits_window_start");
    expect(postgresRateLimitQuery).toContain("on conflict (key, window_start) do update");
  });
});
