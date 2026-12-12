export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  // 0 when allowed; otherwise how long until one more request would pass.
  retryAfterMs: number;
}

// One interface so the store (memory, Postgres, Valkey) can change without
// touching the callers that decide what to limit.
export interface RateLimiter {
  hit(key: string): Promise<RateLimitResult>;
}

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

function checkRule({ limit, windowMs }: RateLimitRule): void {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError("limit must be a positive integer");
  if (!Number.isInteger(windowMs) || windowMs < 1000) throw new RangeError("windowMs must be an integer of at least 1000");
}

// Keys are usually built from request data (IP, email); capping their length
// stops one client from filling memory or index pages with huge keys.
const MAX_KEY_LENGTH = 256;

function checkKey(key: string): void {
  if (key.length === 0 || key.length > MAX_KEY_LENGTH) throw new RangeError("Rate limit key must be 1-256 characters");
}

export interface MemoryLimiterOptions extends RateLimitRule {
  // Oldest keys are evicted past this, so a flood of distinct keys (spoofed
  // IPs, random emails) costs bounded memory instead of crashing the process.
  maxKeys?: number;
  now?: () => number;
}

// Exact sliding window: each key keeps the timestamps of its last `limit`
// hits. Only correct for a single process; use the Postgres limiter (or
// another shared store) when more than one instance serves traffic.
export function memoryRateLimiter(options: MemoryLimiterOptions): RateLimiter {
  checkRule(options);
  const { limit, windowMs, maxKeys = 10_000, now = Date.now } = options;
  const hits = new Map<string, number[]>();
  return {
    async hit(key) {
      checkKey(key);
      const time = now();
      const recent = (hits.get(key) ?? []).filter((at) => at > time - windowMs);
      // Re-inserting moves the key to the end, so Map order is least recently used first.
      hits.delete(key);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { allowed: false, remaining: 0, retryAfterMs: (recent[0] ?? time) + windowMs - time };
      }
      recent.push(time);
      hits.set(key, recent);
      while (hits.size > maxKeys) {
        const oldest = hits.keys().next().value;
        if (oldest === undefined) break;
        hits.delete(oldest);
      }
      return { allowed: true, remaining: limit - recent.length, retryAfterMs: 0 };
    },
  };
}

// Postgres store: a sliding-window counter over two fixed buckets. Constant
// space per key (two rows) and one round trip per hit, at the cost of
// assuming hits in the previous bucket were evenly spread.
export const postgresRateLimitSchema = `
create table if not exists rate_limit_hits (
  key text not null check (char_length(key) between 1 and ${MAX_KEY_LENGTH}),
  window_start timestamptz not null,
  hits integer not null,
  primary key (key, window_start)
);
-- Lets the cleanup delete old buckets without scanning the whole table.
create index if not exists rate_limit_hits_window_start on rate_limit_hits (window_start);
`;

// $1 key, $2 window length in seconds. The upsert is atomic, so concurrent
// hits on one key from many instances are all counted.
export const postgresRateLimitQuery = `
with current_bucket as (
  insert into rate_limit_hits as r (key, window_start, hits)
  values ($1, to_timestamp(floor(extract(epoch from now()) / $2::double precision) * $2::double precision), 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning window_start, hits
)
select
  c.hits as current_hits,
  coalesce(p.hits, 0) as previous_hits,
  extract(epoch from (now() - c.window_start)) as elapsed_seconds
from current_bucket c
left join rate_limit_hits p
  on p.key = $1 and p.window_start = c.window_start - make_interval(secs => $2::double precision)
`;

// Run from the job worker or pg_cron, not per request.
export const postgresRateLimitCleanup = `
delete from rate_limit_hits where window_start < now() - make_interval(secs => 2 * $1::double precision)
`;

export interface RateLimitRow {
  current_hits: number | string;
  previous_hits: number | string;
  elapsed_seconds: number | string;
}

// Drivers differ in call shape and in returning numerics as strings, so the
// caller supplies a one-line adapter, e.g. for pg:
//   (text, values) => pool.query(text, values).then((r) => r.rows)
export type SqlRunner = (text: string, values: readonly unknown[]) => Promise<readonly RateLimitRow[]>;

export function postgresRateLimiter(run: SqlRunner, rule: RateLimitRule): RateLimiter {
  checkRule(rule);
  const { limit, windowMs } = rule;
  const windowSeconds = windowMs / 1000;
  return {
    async hit(key) {
      checkKey(key);
      const [row] = await run(postgresRateLimitQuery, [key, windowSeconds]);
      if (!row) throw new Error("Rate limit query returned no row");
      const current = Number(row.current_hits);
      const previous = Number(row.previous_hits);
      const elapsed = Math.min(Number(row.elapsed_seconds), windowSeconds);
      const weighted = previous * (1 - elapsed / windowSeconds) + current;
      if (weighted > limit) {
        // Earliest moment the weighted count drops back to the limit, assuming no new hits.
        const waitSeconds = previous > 0 ? Math.max(0, ((weighted - limit) / previous) * windowSeconds) : windowSeconds - elapsed;
        return { allowed: false, remaining: 0, retryAfterMs: Math.ceil(Math.min(waitSeconds, windowSeconds * 2) * 1000) };
      }
      return { allowed: true, remaining: Math.floor(limit - weighted), retryAfterMs: 0 };
    },
  };
}
