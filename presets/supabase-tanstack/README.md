# supabase-tanstack

Full-stack starter with Supabase Auth and Postgres, a TanStack Start web app with an admin portal,
and an Expo app, where the security rules live in the database and are covered by tests.

## Features

- Sign-up, sign-in and password reset, all through one reusable account form (web and mobile)
- TOTP two-step verification: enrol with a QR code (or the key by hand), challenge, remove (web and mobile)
- Server-enforced recent sign-in for sensitive actions, with inline re-authentication
- Profile photo upload: bytes checked and re-encoded on the server, private bucket, signed reads
- Email and password change through guarded server routes
- End other sessions or all of them; ended tokens stop working immediately
- Immediate account deletion; owned rows cascade, audit rows keep the event with the person removed
- Admin portal: keyset-paginated users list with email search, role change, suspend/unsuspend, audit log
- Staff writes go through audited database functions (change and audit row in one transaction)
- Row level security on every table, plus a RESTRICTIVE `mfa_and_session` policy
- Shared env validation (client code reads only `VITE_*` / `EXPO_PUBLIC_*`) and neutral error messages
- Database tests against a local Supabase stack; CI for web, mobile and database

## Tech stack

| Layer                       | Technology                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------- |
| Runtime and package manager | Bun 1.4.5 (workspaces)                                                                  |
| Web                         | TanStack Start 1.168, TanStack Router 1.170, React 19.2, Vite 8, Tailwind CSS 4         |
| Server build                | Nitro `node-server` preset                                                              |
| Mobile                      | Expo SDK 58, Expo Router, React Native 0.88, expo-secure-store, expo-image              |
| Backend                     | Supabase (Auth, Postgres 17, PostgREST, Storage), supabase-js 2.119, @supabase/ssr 0.12 |
| Images                      | sharp 0.35 (server-side re-encoding of uploads)                                         |
| Validation                  | Zod 4                                                                                   |
| Tests                       | Vitest 4, `postgres` 4 client for database tests                                        |
| Lint and types              | ESLint 10 (mobile: 9), React Hooks 7, typescript-eslint 8, TypeScript 5.9               |

## Prerequisites

- [Bun](https://bun.sh) 1.4.5
- Docker (runs the local Supabase stack)
- For mobile: Expo Go or an iOS/Android simulator

## Quick start

```sh
bun install
bun run db:start
bunx supabase status
cp apps/web/.env.example apps/web/.env
# paste the URL, publishable key and secret key from `supabase status` into apps/web/.env
bun run dev
```

Open http://localhost:3000 and create an account. To make it an admin:

```sh
docker exec -i supabase_db_supabase-tanstack-starter psql -U postgres -c \
  "insert into public.user_roles (user_id, role) select id, 'admin' from auth.users where email = 'you@example.com';"
```

Staff tools also require two-step verification: turn it on at `/account`, then sign in again.

Mobile:

```sh
cd apps/mobile
bun install
cp .env.example .env
bun run start
```

## Project structure

```
.
├── apps/
│   ├── web/                    TanStack Start app
│   │   └── src/
│   │       ├── components/     account form, MFA, session gate, UI primitives
│   │       ├── lib/            browser client, session hook, API caller, security headers
│   │       │   └── server/     auth guards, account, avatar and admin logic (never bundled for the browser)
│   │       ├── routes/         pages and /api/* server routes
│   │       └── start.ts        request middleware: security headers and CSP nonce
│   └── mobile/                 Expo Router app (own node_modules)
├── packages/
│   ├── shared/                 env, errors, auth rules, pagination, search, redirects, QR, upload limits, database types
│   └── db-tests/               Vitest suites against local Supabase
├── supabase/
│   ├── config.toml
│   └── migrations/
└── MODULES.md
```

## Scripts

| Script                                      | Description                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `bun run dev`                               | Start the web app on port 3000                                                              |
| `bun run build`                             | Build the web server into `apps/web/.output` (also generates the route tree)                |
| `bun run start`                             | Run the built web server                                                                    |
| `bun run lint`                              | Lint the web app                                                                            |
| `bun run typecheck`                         | Type-check every workspace package                                                          |
| `bun run test`                              | Unit tests for shared and web (the client-bundle secret scan runs once `bun run build` has) |
| `bun run test:db`                           | Database tests (local stack only)                                                           |
| `bun run db:start` / `db:stop` / `db:reset` | Manage the local Supabase stack                                                             |
| `bun run db:types`                          | Regenerate `packages/shared/src/database.types.ts`                                          |
| `bun run mobile`                            | Start the Expo dev server                                                                   |

## Environment variables

| Name                                   | Required                   | Description                                      |
| -------------------------------------- | -------------------------- | ------------------------------------------------ |
| `VITE_SUPABASE_URL`                    | yes (web)                  | Supabase API URL, shipped to the browser         |
| `VITE_SUPABASE_PUBLISHABLE_KEY`        | yes (web)                  | Publishable key, shipped to the browser          |
| `SUPABASE_URL`                         | yes (web server, db-tests) | Supabase API URL for server code                 |
| `SUPABASE_PUBLISHABLE_KEY`             | yes (web server, db-tests) | Publishable key used for per-user server clients |
| `SUPABASE_SECRET_KEY`                  | yes (web server, db-tests) | Secret key; bypasses RLS, server only            |
| `RECENT_SIGN_IN_MINUTES`               | no (default 10)            | How long a password sign-in counts as recent     |
| `DATABASE_URL`                         | no (db-tests)              | Direct Postgres URL; defaults to the local stack |
| `EXPO_PUBLIC_SUPABASE_URL`             | yes (mobile)               | Supabase API URL, shipped in the app             |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes (mobile)               | Publishable key, shipped in the app              |

Templates: `apps/web/.env.example`, `apps/mobile/.env.example`, `.env.example` (db-tests).

## Security

Every rule below is enforced on the server or in the database; screens only mirror it.

| Protection                  | How                                                                                                                                                                                                                                                                                                                                                       | Enforced in                                                                                                                              | Tested in                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Row level security          | RLS on every public table; policies wrap `(select auth.uid())` and helpers                                                                                                                                                                                                                                                                                | `supabase/migrations/20260101000000_foundation.sql`                                                                                      | `packages/db-tests/src/rls.test.ts`, `mfa.test.ts`               |
| Two-step and ended sessions | RESTRICTIVE `mfa_and_session` on every public table and on `storage.objects`                                                                                                                                                                                                                                                                              | `20260101000100_mfa_and_session.sql`, `20260101000200_avatars_and_search.sql`                                                            | `packages/db-tests/src/mfa.test.ts`                              |
| Staff powers                | `private.has_role()` needs aal2; `requireStaff()` rereads roles, needs TOTP within 12 h, hides itself as `404`                                                                                                                                                                                                                                            | `foundation.sql`, `apps/web/src/lib/server/auth.ts`                                                                                      | `rls.test.ts`, `apps/web/src/lib/server/guards.test.ts`          |
| Recent sign-in              | Sign-in within `RECENT_SIGN_IN_MINUTES` (plus aal2 if enrolled) for deletion, sessions, email and password change, TOTP enrol/remove, role change and suspension                                                                                                                                                                                          | `apps/web/src/lib/server/auth.ts` (`requireRecentSignIn`), `account.ts`, `admin.ts`                                                      | `auth.test.ts`, `guards.test.ts`                                 |
| TOTP QR code                | Raw SVG from Auth is base64-wrapped, checked as `data:image/svg+xml`, and shown only as `<img>` / expo-image; the key is shown for manual entry                                                                                                                                                                                                           | `packages/shared/src/qr.ts`, `apps/web/src/components/two-step.tsx`, `apps/mobile/src/components/two-step.tsx`                           | `packages/shared/src/qr.test.ts`                                 |
| Strict input                | `z.strictObject` with length limits on every `/api` body and query; JSON bodies capped at 16 KiB                                                                                                                                                                                                                                                          | `apps/web/src/lib/server/http.ts`, `account.ts`, `admin.ts`                                                                              | `http.test.ts`, `guards.test.ts`                                 |
| Cursors                     | Length-capped, base64 JSON checked by a strict schema (ISO time + UUID) before use                                                                                                                                                                                                                                                                        | `packages/shared/src/pagination.ts`                                                                                                      | `pagination.test.ts`, `guards.test.ts`                           |
| Search                      | ILIKE wildcards escaped; `*` refused (PostgREST wildcard); trigram index                                                                                                                                                                                                                                                                                  | `packages/shared/src/search.ts`, `admin.ts`                                                                                              | `search.test.ts`, `packages/db-tests/src/sql-safety.test.ts`     |
| SQL                         | Only parameterised queries; the one dynamic statement uses `format('%I')`; every SECURITY DEFINER function sets `search_path = ''`; no public function executable by `anon`                                                                                                                                                                               | migrations                                                                                                                               | `sql-safety.test.ts`                                             |
| No code execution           | ESLint bans `eval`, implied eval, `new Function`, `child_process`, `vm`                                                                                                                                                                                                                                                                                   | `apps/web/eslint.config.js`, `apps/mobile/eslint.config.js`                                                                              | `apps/web/src/eslint-rules.test.ts`                              |
| No untrusted HTML           | ESLint bans `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML`, `insertAdjacentHTML` (web); `dangerouslySetInnerHTML`, WebView and HTML renderers (mobile)                                                                                                                                                                                                | both `eslint.config.js`                                                                                                                  | `eslint-rules.test.ts`                                           |
| Open redirects              | Post-sign-in `next` kept only if it is a same-origin path                                                                                                                                                                                                                                                                                                 | `packages/shared/src/redirect.ts`, `apps/web/src/routes/sign-in.tsx`                                                                     | `redirect.test.ts`                                               |
| CSRF                        | Every non-GET `/api` request needs `Sec-Fetch-Site: same-origin` (when sent) and an `Origin` with this host; the API also needs a bearer token, which a cross-site form cannot attach                                                                                                                                                                     | `apps/web/src/lib/server/http.ts` (`assertSameOrigin`)                                                                                   | `http.test.ts`                                                   |
| Security headers            | Per-request nonce CSP (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`), HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, COOP on every response, built files included                                                                                       | `apps/web/src/start.ts`, `src/lib/security-headers.ts`, `vite.config.ts` (Nitro `routeRules`)                                            | `security-headers.test.ts`                                       |
| Web session                 | `@supabase/ssr` browser client: session in first-party cookies (`SameSite=Lax`, `Secure`, path `/`), not localStorage. They are set by script, so not httpOnly; the CSP is the guard against script reading them                                                                                                                                          | `apps/web/src/lib/supabase.ts`                                                                                                           | manual (see below)                                               |
| Mobile session              | Chunked into the Keychain / Keystore with expo-secure-store; no AsyncStorage                                                                                                                                                                                                                                                                              | `apps/mobile/src/lib/secure-storage.ts`, `src/lib/supabase.ts`                                                                           | type and lint checks                                             |
| Secret key                  | Only in `lib/server` (the build fails if browser code imports it); server env schema kept out of client modules; built client files scanned for the name and value                                                                                                                                                                                        | `apps/web/vite.config.ts`, `packages/shared/src/server-env.ts`                                                                           | `apps/web/src/client-bundle.test.ts`                             |
| Uploads (photo)             | Multipart with one `file` field; size checked from `Content-Length` before reading (5 MiB); type from magic bytes only; names with more than one extension refused; markup (HTML, script, SVG, XML) anywhere in the bytes refused; decoded and re-encoded to a 512 px WebP, which drops metadata and trailing payloads; random `<owner>/<uuid>.webp` name | `apps/web/src/lib/server/avatar.ts`, `account.ts`                                                                                        | `avatar.test.ts`                                                 |
| Upload storage              | Private `avatars` bucket, `allowed_mime_types = {image/webp}`, `file_size_limit = 512 KiB`; no INSERT/UPDATE policy for API tokens (only the server writes, after checking); owner-only SELECT; `avatar_path` CHECK pins the name format                                                                                                                  | `20260101000200_avatars_and_search.sql`                                                                                                  | `packages/db-tests/src/storage.test.ts`                          |
| Serving uploads             | Short-lived signed URL created with the owner's token, streamed by `/api/account/avatar-file` with `Content-Type: image/webp`, `Content-Disposition: attachment`, `nosniff` and `CSP: default-src 'none'; sandbox`; only signed avatar paths on the configured host are fetched                                                                           | `apps/web/src/lib/server/account.ts`                                                                                                     | `guards.test.ts`                                                 |
| Deletion                    | Every foreign key to `auth.users` or `profiles` is `CASCADE` or `SET NULL`; stored photos removed first                                                                                                                                                                                                                                                   | migrations, `account.ts`                                                                                                                 | `account-deletion.test.ts`                                       |
| Audit                       | Role and suspension changes run in service-role-only SECURITY DEFINER functions that recheck the actor and write the audit row in the same transaction                                                                                                                                                                                                    | `foundation.sql`                                                                                                                         | `rls.test.ts`                                                    |
| Rate limits (Auth)          | Explicit `[auth.rate_limit]`: emails 4/h; SMS, anonymous and web3 off; sign-in/sign-up (and OTP) 30 per 5 min; verifications 30 per 5 min; refreshes 150 per 5 min; per IP                                                                                                                                                                                | `supabase/config.toml`                                                                                                                   | applied by the local stack                                       |
| Rate limits (app)           | Fixed-window counter in `private.rate_limit_hits` via `public.rate_limit_hit()` (SECURITY DEFINER, `search_path = ''`, service role only, one upsert, old windows pruned 20 rows per call). Every mutation route counts per address before authenticating and per person after; over the limit is `429 rate_limited` with the shared neutral words        | `supabase/migrations/20260101000300_rate_limits.sql`, `apps/web/src/lib/server/rate-limit.ts`, `account.ts`, `admin.ts`, `routes/api/**` | `rate-limit.test.ts`, `packages/db-tests/src/sql-safety.test.ts` |
| Dependencies                | Exact versions; `bun audit --audit-level=high` in CI for the workspace and the mobile app                                                                                                                                                                                                                                                                 | `.github/workflows/supabase-tanstack.yml`                                                                                                | CI                                                               |

Known limits:

- The Auth endpoints (`/auth/v1/user`, `/auth/v1/factors`) stay reachable with a person's own
  token, so the recent-sign-in window is a server rule for this app's routes, not a lock on Auth.
  Auth adds its own checks: `secure_password_change` (in `supabase/config.toml`), confirmation of
  both addresses on email change, and aal2 to remove a verified factor.
- The per-address limit trusts the first `X-Forwarded-For` entry, so run behind a proxy that sets
  it; the per-person limit does not depend on it.
- The mobile app has no app server, so it enrols TOTP directly with Auth under those Auth rules.
- Manual check for the web session: after sign-in, the browser's cookie list shows `sb-…-auth-token`
  cookies with `Secure` and `SameSite=Lax`, and localStorage holds no session.

## Testing

```sh
bun run test                       # unit tests
cp .env.example .env               # fill keys from `bunx supabase status`
bun run test:db                    # RLS, MFA policy, storage rules, SQL safety, deletion cascade
```

`db-tests` create and delete accounts and refuse to run against any host but localhost.

## Deployment

`bun run build` produces a standalone Node server in `apps/web/.output`. Run `bun run start` (or
`node apps/web/.output/server/index.mjs`) behind an HTTPS proxy with the server variables set.
Apply migrations to your hosted project with `bunx supabase db push`, and turn on
`enable_confirmations` for email sign-up there. Build the mobile app with EAS.

## Modules

[MODULES.md](MODULES.md) lists each module with its files, dependencies, env vars, migrations,
entry points and how to lift it alone.
