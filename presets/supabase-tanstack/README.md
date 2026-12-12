# supabase-tanstack

Full-stack starter with Supabase Auth and Postgres, a TanStack Start web app with an admin portal,
and an Expo app, where the security rules live in the database and are covered by tests.

## Features

- Sign-up, sign-in and password reset, all through one reusable account form (web and mobile)
- TOTP two-step verification: enrol, challenge, remove
- Server-enforced recent sign-in for sensitive actions, with inline re-authentication
- End other sessions or all of them; ended tokens stop working immediately
- Immediate account deletion; owned rows cascade, audit rows keep the event with the person removed
- Admin portal: keyset-paginated users list, role change, suspend/unsuspend, audit log
- Staff writes go through audited database functions (change and audit row in one transaction)
- Row level security on every table, plus a RESTRICTIVE `mfa_and_session` policy
- Shared env validation (client code reads only `VITE_*` / `EXPO_PUBLIC_*`) and neutral error messages
- Database tests against a local Supabase stack; CI for web, mobile and database

## Tech stack

| Layer | Technology |
| --- | --- |
| Runtime and package manager | Bun 1.4.5 (workspaces) |
| Web | TanStack Start 1.168, TanStack Router 1.170, React 19.2, Vite 8, Tailwind CSS 4 |
| Server build | Nitro `node-server` preset |
| Mobile | Expo SDK 58, Expo Router, React Native 0.88 |
| Backend | Supabase (Auth, Postgres 17, PostgREST), supabase-js 2.119 |
| Validation | Zod 4 |
| Tests | Vitest 4, `postgres` client for database tests |
| Lint and types | ESLint 9, typescript-eslint 8, TypeScript 5.9 |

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
│   │       ├── lib/            browser client, session hook, API caller
│   │       │   └── server/     auth guards, account and admin logic (never bundled for the browser)
│   │       └── routes/         pages and /api/* server routes
│   └── mobile/                 Expo Router app (own node_modules)
├── packages/
│   ├── shared/                 env, errors, auth rules, pagination, database types
│   └── db-tests/               Vitest suites against local Supabase
├── supabase/
│   ├── config.toml
│   └── migrations/
├── .github/workflows/ci.yml
└── MODULES.md
```

## Scripts

| Script | Description |
| --- | --- |
| `bun run dev` | Start the web app on port 3000 |
| `bun run build` | Build the web server into `apps/web/.output` (also generates the route tree) |
| `bun run start` | Run the built web server |
| `bun run lint` | Lint the web app |
| `bun run typecheck` | Type-check every workspace package |
| `bun run test` | Unit tests for shared and web |
| `bun run test:db` | Database tests (local stack only) |
| `bun run db:start` / `db:stop` / `db:reset` | Manage the local Supabase stack |
| `bun run db:types` | Regenerate `packages/shared/src/database.types.ts` |
| `bun run mobile` | Start the Expo dev server |

## Environment variables

| Name | Required | Description |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | yes (web) | Supabase API URL, shipped to the browser |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes (web) | Publishable key, shipped to the browser |
| `SUPABASE_URL` | yes (web server, db-tests) | Supabase API URL for server code |
| `SUPABASE_PUBLISHABLE_KEY` | yes (web server, db-tests) | Publishable key used for per-user server clients |
| `SUPABASE_SECRET_KEY` | yes (web server, db-tests) | Secret key; bypasses RLS, server only |
| `RECENT_SIGN_IN_MINUTES` | no (default 10) | How long a password sign-in counts as recent |
| `DATABASE_URL` | no (db-tests) | Direct Postgres URL; defaults to the local stack |
| `EXPO_PUBLIC_SUPABASE_URL` | yes (mobile) | Supabase API URL, shipped in the app |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes (mobile) | Publishable key, shipped in the app |

Templates: `apps/web/.env.example`, `apps/mobile/.env.example`, `.env.example` (db-tests).

## Security model

- **Row level security.** Every public table has RLS. Policies call `(select auth.uid())` and
  helpers so they run once per statement. People read and edit only their own profile; a column
  grant stops them changing anything but `display_name`.
- **Roles.** `private.has_role()` is true only with an aal2 token, so staff powers need the
  authenticator code. The server's `requireStaff()` also reads roles from the database on each call
  and requires TOTP used within 12 hours; non-staff get `404`.
- **MFA and session policy.** A RESTRICTIVE `mfa_and_session` policy on every table returns nothing
  to an aal1 token once an authenticator is verified, and nothing to a token whose session was
  ended. New tables must add it (template in `supabase/migrations/20260101000100_mfa_and_session.sql`).
- **Sensitive actions.** Account deletion and ending sessions require a password sign-in within
  `RECENT_SIGN_IN_MINUTES` (and aal2 if enrolled), checked on the server.
- **Audit.** Role and suspension changes run in `SECURITY DEFINER` functions callable only by the
  service role; they recheck the actor and write the audit row in the same transaction.
- **Deletion.** Every foreign key to `auth.users` or `profiles` is `CASCADE` or `SET NULL`.
- **Secrets.** Browser and mobile code read only public-prefixed variables; `lib/server` cannot be
  imported into a browser bundle (the build fails).

## Testing

```sh
bun run test                       # unit tests
cp .env.example .env               # fill keys from `bunx supabase status`
bun run test:db                    # RLS, MFA policy on every table, deletion cascade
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
