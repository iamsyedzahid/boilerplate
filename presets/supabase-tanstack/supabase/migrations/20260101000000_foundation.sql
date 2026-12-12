-- Foundation: profiles, roles, the staff audit log and the staff write functions.
--
-- Rules that every later migration follows:
--   * Policies call auth.uid() and helpers through (SELECT ...), so Postgres runs them once per
--     statement instead of once per row.
--   * Every foreign key to auth.users is ON DELETE CASCADE (data owned by the person) or SET NULL
--     (records that must outlive them, such as the audit log). packages/db-tests enforces this.
--   * Staff writes go through SECURITY DEFINER functions callable only by the service role, so the
--     change and its audit row commit together and no API token can skip the audit.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
-- Policies run as the caller, so the caller needs USAGE to reach the helper functions. The schema
-- is not in [api] schemas, so nothing in it is reachable through the REST API.
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE TYPE public.app_role AS ENUM ('user', 'moderator', 'admin');

-- Profiles ------------------------------------------------------------------------------------------

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  -- Copied from auth.users by trigger so the staff list needs no per-row Auth API call.
  email text,
  display_name text CHECK (char_length(display_name) BETWEEN 1 AND 60),
  suspended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Keyset order of the staff user list.
CREATE INDEX profiles_created_at_id_idx ON public.profiles (created_at DESC, id DESC);

CREATE FUNCTION private.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER profiles_touch_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

-- Every account gets a profile in the same transaction as sign-up, so no screen has to create one.
CREATE FUNCTION private.create_profile_for_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, email) VALUES (NEW.id, NEW.email)
    ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.create_profile_for_new_user() FROM PUBLIC;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.create_profile_for_new_user();
CREATE TRIGGER on_auth_user_email_changed AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.create_profile_for_new_user();

-- Roles ---------------------------------------------------------------------------------------------

-- One row per person with a role above 'user'; no row means 'user'. References profiles (which
-- cascades from auth.users) so the staff list can embed the role in one query.
CREATE TABLE public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now()
);

-- Staff powers need an aal2 token (authenticator code entered), so a stolen password alone never
-- reaches staff data. SECURITY DEFINER lets user_roles policies call it without recursing.
CREATE FUNCTION private.has_role(_role public.app_role) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT auth.jwt()) ->> 'aal', '') = 'aal2'
    AND EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = (SELECT auth.uid()) AND (role = _role OR role = 'admin')
    )
$$;
REVOKE ALL ON FUNCTION private.has_role(public.app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.has_role(public.app_role) TO authenticated;

-- Audit log -----------------------------------------------------------------------------------------

CREATE TABLE public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- SET NULL: the record of what staff did must survive either person deleting their account.
  actor_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  target_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('role.set', 'user.suspend', 'user.unsuspend')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_log_created_at_id_idx ON public.admin_audit_log (created_at DESC, id DESC);
CREATE INDEX admin_audit_log_actor_id_idx ON public.admin_audit_log (actor_id);
CREATE INDEX admin_audit_log_target_id_idx ON public.admin_audit_log (target_id);

-- Row level security --------------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.profiles, public.user_roles, public.admin_audit_log FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.profiles, public.user_roles, public.admin_audit_log
  FROM authenticated;
-- Column grant: a person can rename themselves but never clear their own suspension.
GRANT UPDATE (display_name) ON public.profiles TO authenticated;

CREATE POLICY profiles_select_own_or_staff ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT private.has_role('moderator')));

CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY user_roles_select_own_or_staff ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.has_role('moderator')));

CREATE POLICY admin_audit_log_select_admin ON public.admin_audit_log FOR SELECT TO authenticated
  USING ((SELECT private.has_role('admin')));

-- Staff write functions -----------------------------------------------------------------------------
-- Called by server code after requireStaff(); they re-check the actor's role here so a bug in the
-- server cannot grant powers the database would refuse.

CREATE FUNCTION public.staff_set_role(_actor uuid, _target uuid, _role public.app_role)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _previous public.app_role;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin') THEN
    RAISE EXCEPTION 'actor is not an admin' USING ERRCODE = '42501';
  END IF;
  IF _actor = _target THEN
    RAISE EXCEPTION 'staff cannot change their own role' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _target) THEN
    RAISE EXCEPTION 'target not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT role INTO _previous FROM public.user_roles WHERE user_id = _target FOR UPDATE;
  _previous := coalesce(_previous, 'user');
  IF _previous = _role THEN
    RETURN;
  END IF;

  IF _role = 'user' THEN
    DELETE FROM public.user_roles WHERE user_id = _target;
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (_target, _role)
      ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, granted_at = now();
  END IF;

  INSERT INTO public.admin_audit_log (actor_id, target_id, action, details)
  VALUES (_actor, _target, 'role.set', jsonb_build_object('from', _previous, 'to', _role));
END $$;

CREATE FUNCTION public.staff_set_suspended(_actor uuid, _target uuid, _suspended boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  _was timestamptz;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role IN ('moderator', 'admin')
  ) THEN
    RAISE EXCEPTION 'actor is not staff' USING ERRCODE = '42501';
  END IF;
  IF _actor = _target OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _target AND role = 'admin') THEN
    RAISE EXCEPTION 'target cannot be suspended' USING ERRCODE = '42501';
  END IF;

  SELECT suspended_at INTO _was FROM public.profiles WHERE id = _target FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target not found' USING ERRCODE = 'P0002';
  END IF;
  -- Repeating the same request is a no-op, so a retried call writes no second audit row.
  IF (_was IS NOT NULL) = _suspended THEN
    RETURN;
  END IF;

  UPDATE public.profiles SET suspended_at = CASE WHEN _suspended THEN now() END WHERE id = _target;
  -- Ending every session makes private.session_ok() refuse the person's live tokens at once; the
  -- server also bans the account in Auth so no new session can start.
  IF _suspended THEN
    DELETE FROM auth.sessions WHERE user_id = _target;
  END IF;
  INSERT INTO public.admin_audit_log (actor_id, target_id, action)
  VALUES (_actor, _target, CASE WHEN _suspended THEN 'user.suspend' ELSE 'user.unsuspend' END);
END $$;

REVOKE ALL ON FUNCTION public.staff_set_role(uuid, uuid, public.app_role) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_set_suspended(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_role(uuid, uuid, public.app_role) TO service_role;
GRANT EXECUTE ON FUNCTION public.staff_set_suspended(uuid, uuid, boolean) TO service_role;
