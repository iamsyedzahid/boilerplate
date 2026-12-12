-- Fixed-window rate limits for the app's own mutation routes (Auth has its own, in config.toml).
--
-- One row per (key, window); a hit is a single upsert on the primary key, so it is cheap and safe
-- under concurrency. The table is in the private schema (not reachable through the API) and only
-- the server, with the secret key, can call the function.

CREATE TABLE private.rate_limit_hits (
  key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 200),
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  PRIMARY KEY (key, window_start)
);
-- Serves the pruning delete below.
CREATE INDEX rate_limit_hits_window_start_idx ON private.rate_limit_hits (window_start);

-- Private table, never exposed; RLS on with no policies means only owners and the service role
-- read it, so the public-table mfa_and_session rule has nothing to guard here.
ALTER TABLE private.rate_limit_hits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.rate_limit_hits FROM PUBLIC, anon, authenticated;

-- Counts one hit for _key and returns true while the window's count is within _limit.
CREATE FUNCTION public.rate_limit_hit(_key text, _limit integer, _window_seconds integer)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _window timestamptz;
  _hits integer;
BEGIN
  IF _limit < 1 OR _window_seconds < 1 OR _window_seconds > 86400 THEN
    RAISE EXCEPTION 'invalid rate limit' USING ERRCODE = '22023';
  END IF;
  _window := to_timestamp(floor(extract(epoch FROM now()) / _window_seconds) * _window_seconds);

  INSERT INTO private.rate_limit_hits AS r (key, window_start) VALUES (_key, _window)
  ON CONFLICT (key, window_start) DO UPDATE SET hits = r.hits + 1
  RETURNING hits INTO _hits;

  -- Bounded cleanup on each call: old windows go a few rows at a time, so no job is needed and
  -- no call does unbounded work.
  DELETE FROM private.rate_limit_hits
  WHERE ctid IN (
    SELECT ctid FROM private.rate_limit_hits
    WHERE window_start < now() - interval '1 day'
    LIMIT 20
  );

  RETURN _hits <= _limit;
END $$;

REVOKE ALL ON FUNCTION public.rate_limit_hit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, integer, integer) TO service_role;
