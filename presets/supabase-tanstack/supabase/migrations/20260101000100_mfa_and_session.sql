-- Two-step verification and ended sessions, enforced by the database rather than by screens.
--
-- private.mfa_ok(): a person with a verified authenticator gets nothing until they enter its code
--   (aal2). With only the password they hold an aal1 token that would otherwise work on the API.
-- private.session_ok(): a token whose session was ended (sign out everywhere, password change)
--   stops working at once instead of when it expires.
--
-- Both are attached to every public table as one RESTRICTIVE policy, ANDed with the table's own
-- permissive policies. TO authenticated only, so anonymous public reads are unaffected.
-- packages/db-tests/src/mfa.test.ts fails when a table is missing it. Template for a new table:
--
--   CREATE POLICY mfa_and_session ON public.<table> AS RESTRICTIVE FOR ALL TO authenticated
--     USING ((SELECT private.mfa_ok()) AND (SELECT private.session_ok()))
--     WITH CHECK ((SELECT private.mfa_ok()) AND (SELECT private.session_ok()));

CREATE FUNCTION private.mfa_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT auth.jwt()) ->> 'aal', '') = 'aal2'
    OR NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors
      WHERE user_id = (SELECT auth.uid()) AND status = 'verified'
    )
$$;
REVOKE ALL ON FUNCTION private.mfa_ok() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.mfa_ok() TO authenticated;

-- A token without a session id is refused.
CREATE FUNCTION private.session_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.sessions
    WHERE id = nullif((SELECT auth.jwt()) ->> 'session_id', '')::uuid
      AND user_id = (SELECT auth.uid())
  )
$$;
REVOKE ALL ON FUNCTION private.session_ok() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.session_ok() TO authenticated;

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format(
      'CREATE POLICY mfa_and_session ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT private.mfa_ok()) AND (SELECT private.session_ok())) '
      'WITH CHECK ((SELECT private.mfa_ok()) AND (SELECT private.session_ok()))',
      t.relname
    );
  END LOOP;
END $$;
