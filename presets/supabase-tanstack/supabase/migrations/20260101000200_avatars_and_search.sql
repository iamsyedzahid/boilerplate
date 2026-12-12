-- Profile photos in a private bucket, and the index behind the staff email search.
--
-- Only the server writes avatar objects (with the secret key, after checking the bytes and
-- re-encoding them), so no INSERT or UPDATE policy exists for API tokens: nothing a browser sends
-- reaches the bucket unchecked. People read only objects under their own id prefix, through signed
-- URLs the server creates with their token.

ALTER TABLE public.profiles
  ADD COLUMN avatar_path text
    -- The server names every object <owner id>/<random uuid>.webp; nothing else can be stored here.
    CHECK (avatar_path ~ ('^' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'));

-- Staff search matches any part of an email with ILIKE, which a btree index cannot serve.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX profiles_email_trgm_idx ON public.profiles USING gin (email extensions.gin_trgm_ops);

-- The storage API itself refuses anything but WebP and anything over 512 KiB, a second line behind
-- the server's own checks. A re-encoded 512x512 WebP is far smaller.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', false, 524288, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY avatars_select_own ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

-- Same rule as every public table: no file access at aal1 once an authenticator is verified, and
-- none for an ended session.
CREATE POLICY mfa_and_session ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT private.mfa_ok()) AND (SELECT private.session_ok()))
  WITH CHECK ((SELECT private.mfa_ok()) AND (SELECT private.session_ok()));
