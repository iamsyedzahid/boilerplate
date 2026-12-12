# Modules

Each module below can be lifted into another project. Paths are relative to this preset. "Deps"
are npm packages at the versions pinned in the listed `package.json`. Migrations must be copied in
order, with timestamps re-stamped after the target project's newest migration.

---

## shared-env

- **Purpose:** validate configuration; client code may read only `VITE_*` / `EXPO_PUBLIC_*` names.
- **Files:** `packages/shared/src/env.ts`, `packages/shared/src/env.test.ts`, `apps/web/src/lib/env.ts`, `apps/web/src/lib/server/env.ts`
- **Deps:** `zod`
- **Env vars:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `RECENT_SIGN_IN_MINUTES`
- **Migrations:** none
- **Entry points:** `readPublicEnv(source, names)`, `readServerEnv(source)`, `serverEnv()`
- **Lift alone:** copy `env.ts`; edit `serverEnvSchema` for your variables. The ESLint `no-restricted-syntax` rule in `apps/web/eslint.config.js` is the matching lint guard.

## shared-errors

- **Purpose:** one list of error codes, neutral words and HTTP statuses for both apps and the server.
- **Files:** `packages/shared/src/errors.ts`, `packages/shared/src/errors.test.ts`
- **Deps:** none
- **Env vars:** none
- **Migrations:** none
- **Entry points:** `ERROR_CODES`, `ERROR_MESSAGES`, `ERROR_STATUS`, `isErrorCode`, `authErrorMessage`
- **Lift alone:** copy the file.

## shared-pagination

- **Purpose:** keyset pagination on `(created_at desc, id desc)` with a hard page limit; no OFFSET.
- **Files:** `packages/shared/src/pagination.ts`, `packages/shared/src/pagination.test.ts`
- **Deps:** `zod`
- **Env vars:** none
- **Migrations:** any table paged this way needs an index on `(created_at DESC, id DESC)`.
- **Entry points:** `PAGE_LIMIT`, `encodeCursor`, `decodeCursor`, `afterCursorFilter` (PostgREST `or` filter), `toPage`
- **Lift alone:** copy the file; query `.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(PAGE_LIMIT + 1)` and pass rows to `toPage`.

## db-foundation

- **Purpose:** `profiles` (created by trigger at sign-up, email mirrored), roles (`user_roles`, `private.has_role` needing aal2), `admin_audit_log`, and audited staff write functions.
- **Files:** `supabase/migrations/20260101000000_foundation.sql`, `supabase/config.toml`, `packages/shared/src/database.types.ts`
- **Deps:** Supabase CLI (`supabase` dev dependency in root `package.json`)
- **Env vars:** none
- **Migrations:** `20260101000000_foundation.sql`
- **Entry points:** tables `public.profiles`, `public.user_roles`, `public.admin_audit_log`; functions `private.has_role(app_role)`, `public.staff_set_role(_actor, _target, _role)`, `public.staff_set_suspended(_actor, _target, _suspended)` (service role only; they recheck the actor's role, write the audit row in the same transaction, and are idempotent).
- **Lift alone:** copy the migration and run `bun run db:types`. Suspension deletes the person's `auth.sessions` rows; on hosts where `auth` is owned by another role, grant that delete to the function owner.

## db-mfa-session

- **Purpose:** RESTRICTIVE `mfa_and_session` policy on every public table: no data at aal1 once an authenticator is verified, and ended sessions stop working at once.
- **Files:** `supabase/migrations/20260101000100_mfa_and_session.sql`
- **Deps:** none
- **Env vars:** none
- **Migrations:** `20260101000100_mfa_and_session.sql` (after any tables it should cover; add the template policy to later tables by hand)
- **Entry points:** `private.mfa_ok()`, `private.session_ok()`, policy `mfa_and_session`
- **Lift alone:** needs a `private` schema with `USAGE` granted to `authenticated` (created in db-foundation). Copy `packages/db-tests/src/mfa.test.ts` to keep it enforced.

## db-tests

- **Purpose:** prove the database rules against a local stack.
- **Files:** `packages/db-tests/**` (`global-setup.ts` refuses non-local hosts; `helpers.ts`; `rls.test.ts`, `mfa.test.ts`, `account-deletion.test.ts`)
- **Deps:** `@supabase/supabase-js`, `postgres`, `vitest`
- **Env vars:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`
- **Migrations:** db-foundation, db-mfa-session
- **Entry points:** `bun run test:db`; helpers `createUser`, `deleteUser`, `asClaims` (run SQL as `authenticated` with hand-made JWT claims, rolled back), `insertSession`
- **Lift alone:** copy the package; the two policy-wide tests (`mfa.test.ts` first test, `account-deletion.test.ts` first test) are schema-agnostic.

## web-auth-guard

- **Purpose:** server-side authentication for `/api/*` routes: token checked with the Auth server, recent-sign-in guard, staff guard, safe JSON errors.
- **Files:** `apps/web/src/lib/server/auth.ts`, `apps/web/src/lib/server/http.ts`, `apps/web/src/lib/server/supabase.ts`, `apps/web/src/lib/server/auth.test.ts`, `apps/web/vite.config.ts` (`importProtection` keeps `lib/server` out of browser bundles)
- **Deps:** `@supabase/supabase-js`, `@tanstack/react-start`
- **Env vars:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `RECENT_SIGN_IN_MINUTES`
- **Migrations:** db-foundation (for `requireStaff`)
- **Entry points:** `authenticate(request)`, `requireRecentSignIn(ctx)`, `requireStaff(ctx, role)`, `handle(fn)`, `json`, `GuardError`, `serviceClient()`, `userClient(token)`
- **Lift alone:** copy the four files plus shared-env, shared-errors and `packages/shared/src/auth-rules.ts`.

## web-auth-ui

- **Purpose:** one account form for sign-in, sign-up, reset and inline re-authentication; TOTP challenge; TOTP enrol/remove; password reset landing.
- **Files:** `apps/web/src/components/account-form.tsx`, `mfa-challenge.tsx`, `two-step.tsx`, `require-session.tsx`, `sensitive-action.tsx`, `ui.tsx`; `apps/web/src/lib/supabase.ts`, `session.ts`, `api.ts`; routes `sign-in.tsx`, `sign-up.tsx`, `forgot-password.tsx`, `reset-password.tsx`
- **Deps:** `@supabase/supabase-js`, `@tanstack/react-router`, `react`, `tailwindcss`
- **Env vars:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
- **Migrations:** none (Auth only); `supabase/config.toml` `[auth.mfa.totp]` must be enabled
- **Entry points:** `<AccountForm mode lockedEmail? onDone>`, `<MfaChallenge onDone>`, `<TwoStep>`, `<RequireSession>{(session) => ...}</RequireSession>`, `useSensitiveAction(email)` (retries after inline sign-in when the server answers `reauth_required`), `api(path, {method, body})`
- **Lift alone:** copy the files; colors come from `apps/web/src/styles.css` tokens.

## web-account

- **Purpose:** profile edit (browser client under RLS), end other or all sessions, immediate account deletion.
- **Files:** `apps/web/src/routes/account.tsx`, `apps/web/src/lib/server/account.ts`, `apps/web/src/routes/api/account/delete.ts`, `apps/web/src/routes/api/account/sessions.ts`
- **Deps:** `zod`, web-auth-guard, web-auth-ui
- **Env vars:** as web-auth-guard
- **Migrations:** db-foundation
- **Entry points:** `POST /api/account/delete {confirm:"DELETE"}`, `POST /api/account/sessions {scope:"others"|"global"}` (both need a recent sign-in, plus aal2 if enrolled)
- **Lift alone:** deletion relies on every foreign key being CASCADE or SET NULL.

## web-admin

- **Purpose:** staff portal: users list (keyset), role change, suspend/unsuspend (database + Auth ban), audit log view.
- **Files:** `apps/web/src/routes/admin.tsx`, `apps/web/src/lib/server/admin.ts`, `apps/web/src/routes/api/admin/users.ts`, `role.ts`, `suspend.ts`, `audit.ts`
- **Deps:** `zod`, shared-pagination, web-auth-guard
- **Env vars:** as web-auth-guard
- **Migrations:** db-foundation, db-mfa-session
- **Entry points:** `GET /api/admin/users?cursor=` (moderator), `GET /api/admin/audit?cursor=` (admin), `POST /api/admin/role {userId, role}` (admin), `POST /api/admin/suspend {userId, suspended}` (moderator). Non-staff get `not_found`; staff need TOTP used within 12 hours.
- **Lift alone:** reads use the staff member's token (RLS applies); writes call the `staff_*` functions with the secret key.

## mobile-auth-profile

- **Purpose:** Expo app with session persistence, the shared account form, TOTP challenge and profile edit.
- **Files:** `apps/mobile/**` (`src/lib/supabase.ts`, `src/lib/session.tsx`, `src/components/*`, `src/app/_layout.tsx`, `src/app/sign-in.tsx`, `src/app/index.tsx`, `metro.config.js`)
- **Deps:** see `apps/mobile/package.json` (Expo SDK 58, `expo-sqlite` for session storage)
- **Env vars:** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- **Migrations:** db-foundation
- **Entry points:** `expo-router/entry`; routes are guarded with `Stack.Protected`
- **Lift alone:** keep `metro.config.js` if `@app/shared` stays a linked folder; otherwise install it as a package.
