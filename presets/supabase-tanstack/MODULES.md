# Modules

Each module below can be lifted into another project. Paths are relative to this preset. "Deps"
are npm packages at the versions pinned in the listed `package.json`. Migrations must be copied in
order, with timestamps re-stamped after the target project's newest migration.

---

## shared-env

- **Purpose:** validate configuration; client code may read only `VITE_*` / `EXPO_PUBLIC_*` names.
- **Files:** `packages/shared/src/env.ts`, `packages/shared/src/server-env.ts` (kept apart so client bundles never contain server variable names), `packages/shared/src/env.test.ts`, `apps/web/src/lib/env.ts`, `apps/web/src/lib/server/env.ts`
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
- **Entry points:** `PAGE_LIMIT`, `encodeCursor`, `decodeCursor` (length-capped, strict schema; `null` for anything tampered), `afterCursorFilter` (PostgREST `or` filter), `toPage`
- **Lift alone:** copy the file; query `.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(PAGE_LIMIT + 1)` and pass rows to `toPage`.

## shared-input-safety

- **Purpose:** small rules both apps and the server share: ILIKE escaping, same-origin redirect targets, TOTP QR data URIs, upload limits.
- **Files:** `packages/shared/src/search.ts`, `redirect.ts`, `qr.ts`, `upload.ts` and their `*.test.ts`
- **Deps:** `zod`
- **Env vars:** none
- **Migrations:** none
- **Entry points:** `searchSchema`, `escapeLike(text)`, `safeRedirectPath(value)`, `isSvgDataUri(value)`, `svgDataUri(markup)`, `svgMarkupFromClient(qrCode)`, `AVATAR_MAX_BYTES`, `AVATAR_INPUT_TYPES`, `AVATAR_SIZE`
- **Lift alone:** copy the files; no other module is needed.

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

## db-avatars-search

- **Purpose:** private `avatars` bucket (WebP only, 512 KiB, no token writes, owner-only reads), `mfa_and_session` on `storage.objects`, `profiles.avatar_path` with a CHECK on the name format, trigram index for the staff email search.
- **Files:** `supabase/migrations/20260101000200_avatars_and_search.sql`
- **Deps:** Postgres `pg_trgm` (created in `extensions`)
- **Env vars:** none
- **Migrations:** `20260101000200_avatars_and_search.sql` (after db-foundation and db-mfa-session)
- **Entry points:** bucket `avatars`, policies `avatars_select_own` and `mfa_and_session` on `storage.objects`, column `profiles.avatar_path`, index `profiles_email_trgm_idx`
- **Lift alone:** needs `private.mfa_ok()`/`private.session_ok()` from db-mfa-session; run `bun run db:types` after.

## rate-limit

- **Purpose:** fixed-window limits on the app's own mutation routes, per address before authentication and per person after; Auth's own limits set explicitly in `supabase/config.toml`.
- **Files:** `supabase/migrations/20260101000300_rate_limits.sql`, `apps/web/src/lib/server/rate-limit.ts`, `rate-limit.test.ts`, `supabase/config.toml` (`[auth.rate_limit]`)
- **Deps:** web-auth-guard, shared-errors (`rate_limited`)
- **Env vars:** none
- **Migrations:** `20260101000300_rate_limits.sql` (needs the `private` schema from db-foundation)
- **Entry points:** `rateLimit(action, {userId} | {ip})`, `authenticateLimited(action, request)`, `RATE_LIMITS`, `public.rate_limit_hit(_key, _limit, _window_seconds)` (service role only)
- **Lift alone:** copy the migration and helper, edit `RATE_LIMITS`; keep a proxy that sets `X-Forwarded-For`.

## db-tests

- **Purpose:** prove the database rules against a local stack.
- **Files:** `packages/db-tests/**` (`global-setup.ts` refuses non-local hosts; `helpers.ts`; `rls.test.ts`, `mfa.test.ts`, `account-deletion.test.ts`, `storage.test.ts`, `sql-safety.test.ts`)
- **Deps:** `@supabase/supabase-js`, `postgres` 4 (ES module, Node 20+ or Bun; the server types each parameter), `vitest`
- **Env vars:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`
- **Migrations:** db-foundation, db-mfa-session, db-avatars-search, rate-limit (the local stack must run storage-api)
- **Entry points:** `bun run test:db`; helpers `createUser`, `deleteUser`, `asClaims` (run SQL as `authenticated` with hand-made JWT claims, undone with `tx.rollback()`), `insertSession`
- **Lift alone:** copy the package; the policy-wide tests (`mfa.test.ts` first test, `account-deletion.test.ts` first test, all of `sql-safety.test.ts`) are schema-agnostic.

## web-auth-guard

- **Purpose:** server-side authentication for `/api/*` routes: token checked with the Auth server, recent-sign-in guard, staff guard, Origin (CSRF) check, size-capped JSON bodies, safe JSON errors.
- **Files:** `apps/web/src/lib/server/auth.ts`, `apps/web/src/lib/server/http.ts`, `apps/web/src/lib/server/supabase.ts`, `apps/web/src/lib/server/auth.test.ts`, `http.test.ts`, `guards.test.ts`, `apps/web/vite.config.ts` (`importProtection` keeps `lib/server` out of browser bundles), `apps/web/src/client-bundle.test.ts` (scans the built client for the secret key)
- **Deps:** `@supabase/supabase-js`, `@tanstack/react-start`
- **Env vars:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `RECENT_SIGN_IN_MINUTES`
- **Migrations:** db-foundation (for `requireStaff`)
- **Entry points:** `authenticate(request)`, `requireRecentSignIn(ctx)`, `requireStaff(ctx, role)`, `handle(fn)` (runs `assertSameOrigin` on every non-GET), `readJson(request)`, `parseOrInvalid(schema, value)`, `queryOf(request)`, `json`, `GuardError`, `serviceClient()`, `userClient(token)`, `authAsUser(token, method, path, body)`
- **Lift alone:** copy the four files plus shared-env, shared-errors and `packages/shared/src/auth-rules.ts`.

## web-security-headers

- **Purpose:** CSP with a fresh nonce per request (applied to every script the router renders), HSTS, nosniff, Referrer-Policy, X-Frame-Options, Permissions-Policy and COOP on every response, built files included; ESLint bans on `eval`, `new Function`, `child_process`, `vm` and HTML injection.
- **Files:** `apps/web/src/start.ts`, `apps/web/src/router.tsx` (`ssr.nonce`), `apps/web/src/lib/security-headers.ts`, `security-headers.test.ts`, `apps/web/vite.config.ts` (Nitro `routeRules` for built files), `apps/web/eslint.config.js`, `apps/web/src/eslint-rules.test.ts`
- **Deps:** `@tanstack/react-start`, `nitro`
- **Env vars:** `VITE_SUPABASE_URL` (allowed in `connect-src`)
- **Migrations:** none
- **Entry points:** `BASE_SECURITY_HEADERS`, `contentSecurityPolicy(nonce, supabaseOrigin)`, `createNonce()`, `startInstance`
- **Lift alone:** copy the files; widen `connect-src`/`img-src` for any other origin the browser must reach. The full CSP applies to built servers only, because Vite's dev server injects unnonced scripts.

## web-auth-ui

- **Purpose:** one account form for sign-in, sign-up, reset and inline re-authentication (password, then the authenticator code when enrolled); TOTP challenge; TOTP enrol with QR image and manual key, and remove; password reset landing; post-sign-in redirect to a same-origin `next` path.
- **Files:** `apps/web/src/components/account-form.tsx`, `mfa-challenge.tsx`, `two-step.tsx`, `require-session.tsx`, `sensitive-action.tsx`, `ui.tsx`; `apps/web/src/lib/supabase.ts`, `session.ts`, `api.ts`; routes `sign-in.tsx`, `sign-up.tsx`, `forgot-password.tsx`, `reset-password.tsx`
- **Deps:** `@supabase/supabase-js`, `@supabase/ssr` (cookie session instead of localStorage), `@tanstack/react-router`, `react`, `tailwindcss`, shared-input-safety
- **Env vars:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
- **Migrations:** none (Auth only); `supabase/config.toml` `[auth.mfa.totp]` must be enabled
- **Entry points:** `<AccountForm mode lockedEmail? onDone>`, `<MfaChallenge onDone>`, `<TwoStep email>`, `<RequireSession>{(session) => ...}</RequireSession>`, `useSensitiveAction(email)` (asks inline for the password on `reauth_required` and for the code on `mfa_required`, then retries), `api(path, {method, body})`
- **Lift alone:** copy the files; colors come from `apps/web/src/styles.css` tokens.

## web-account

- **Purpose:** profile edit (browser client under RLS), profile photo, email and password change, TOTP enrol/remove, end other or all sessions, immediate account deletion.
- **Files:** `apps/web/src/routes/account.tsx`, `apps/web/src/routes/reset-password.tsx`, `apps/web/src/lib/server/account.ts`, `apps/web/src/lib/server/avatar.ts`, `avatar.test.ts`, `apps/web/src/routes/api/account/{delete,sessions,email,password,mfa,avatar,avatar-file}.ts`
- **Deps:** `zod`, `sharp` (re-encodes uploads), web-auth-guard, web-auth-ui
- **Env vars:** as web-auth-guard
- **Migrations:** db-foundation, db-avatars-search
- **Entry points:** `POST /api/account/delete {confirm:"DELETE"}`, `POST /api/account/sessions {scope:"others"|"global"}`, `POST /api/account/email {email}`, `POST /api/account/password {password}`, `POST /api/account/mfa {action:"enroll"} | {action:"unenroll", factorId}` (all need a recent sign-in, plus aal2 if enrolled); `POST /api/account/avatar` (multipart, one `file` field), `GET /api/account/avatar` (`{url}` or `{url:null}`), `GET /api/account/avatar-file?u=` (streams a signed photo with safe headers)
- **Lift alone:** deletion relies on every foreign key being CASCADE or SET NULL. sharp ships native binaries per platform; Nitro copies them into `.output/server/node_modules`.

## web-admin

- **Purpose:** staff portal: users list (keyset, email search), role change, suspend/unsuspend (database + Auth ban), audit log view.
- **Files:** `apps/web/src/routes/admin.tsx`, `apps/web/src/lib/server/admin.ts`, `apps/web/src/routes/api/admin/users.ts`, `role.ts`, `suspend.ts`, `audit.ts`
- **Deps:** `zod`, shared-pagination, shared-input-safety, web-auth-guard
- **Env vars:** as web-auth-guard
- **Migrations:** db-foundation, db-mfa-session, db-avatars-search (search index)
- **Entry points:** `GET /api/admin/users?cursor=&q=` (moderator), `GET /api/admin/audit?cursor=` (admin), `POST /api/admin/role {userId, role}` (admin), `POST /api/admin/suspend {userId, suspended}` (moderator). Non-staff get `not_found` whatever they send (input is parsed after the staff check); staff need TOTP used within 12 hours, and writes also need a recent sign-in.
- **Lift alone:** reads use the staff member's token (RLS applies); writes call the `staff_*` functions with the secret key.

## mobile-auth-profile

- **Purpose:** Expo app with the session in the device key store, the shared account form, TOTP challenge, TOTP enrol (QR image and manual key) and remove, and profile edit.
- **Files:** `apps/mobile/**` (`src/lib/supabase.ts`, `src/lib/secure-storage.ts`, `src/lib/session.tsx`, `src/components/*` including `two-step.tsx`, `src/app/_layout.tsx`, `src/app/sign-in.tsx`, `src/app/index.tsx`, `metro.config.js`, `eslint.config.js`)
- **Deps:** see `apps/mobile/package.json` (Expo SDK 58, `expo-secure-store` for the session, `expo-image` because React Native's Image cannot draw SVG; ESLint stays on 9 because `eslint-config-expo` declares `eslint <10`)
- **Env vars:** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- **Migrations:** db-foundation
- **Entry points:** `expo-router/entry`; routes are guarded with `Stack.Protected`
- **Lift alone:** keep `metro.config.js` if `@app/shared` stays a linked folder; otherwise install it as a package.
