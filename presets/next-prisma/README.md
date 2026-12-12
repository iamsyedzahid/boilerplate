# next-prisma

A Next.js App Router starter with Prisma, better-auth, two-step sign-in and a server-guarded admin portal.

## Features

- Email and password sign-up, sign-in and sign-out, with required email verification
- Password reset by emailed link; other sessions are signed out on reset
- Optional TOTP two-step verification with backup codes
- Signed-in device list with per-device and "all other devices" sign-out
- One account form shared by every entry screen
- Roles (`user`, `admin`) checked on the server in every protected page and action
- Admin portal: users table with search and keyset pagination, role change, suspend and reinstate, audit log
- Rate limits on auth routes, stored in Postgres so they hold across instances
- Idempotent admin writes (one audit row per submission key)
- Zod-validated environment; only `NEXT_PUBLIC_*` values reach the browser
- Neutral user-facing error wording; causes are logged on the server as JSON lines

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, React 19) |
| Auth | better-auth 1.7 (email/password, twoFactor plugin) |
| Database | PostgreSQL 14+ via Prisma 6 |
| Validation | Zod 4 |
| Mail | Nodemailer over SMTP |
| Tests | Vitest 3 |
| Package manager | pnpm 9 |

## Prerequisites

- Node.js 20.19 or newer
- pnpm 9 (`corepack enable`)
- PostgreSQL 14 or newer with the `pg_trgm` extension available (bundled with standard Postgres)

## Quick start

```bash
pnpm install
cp .env.example .env          # then set BETTER_AUTH_SECRET, SEED_ADMIN_PASSWORD and DATABASE_URL
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open http://localhost:3000 and sign in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. With `SMTP_URL` empty in development, verification and reset links are printed to the server log.

## Project structure

```
prisma/
  schema.prisma            models, enums and indexes
  migrations/              SQL migrations (applied with pnpm db:migrate)
  seed.ts                  creates or repairs the first admin
src/
  env/client.ts            NEXT_PUBLIC_* schema (browser-safe)
  env/server.ts            server-only schema, parsed on first use
  lib/                     framework-free logic shared by client and server
    authz.ts               role and suspension rules
    pagination.ts          keyset cursor helpers
    messages.ts            neutral user-facing wording
    auth-client.ts         better-auth browser client
  server/                  server-only modules
    auth.ts                better-auth instance
    guards.ts              requireUser / requireAdmin
    admin.ts               user and audit queries, audited admin writes
    db.ts  log.ts  mail.ts
  components/              AccountForm, SignOutButton
  app/
    (entry)/               sign-in, sign-up, forgot-password, reset-password, verify-email
    account/               devices and two-step settings
    admin/                 users, audit log, server actions
    api/auth/[...all]/     better-auth route handler
tests/                     Vitest unit tests
```

## Scripts

| Script | Description |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm build` | Production build (standalone output) |
| `pnpm start` | Serve the production build |
| `pnpm lint` | ESLint (Next.js core web vitals + TypeScript rules) |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Run Vitest once |
| `pnpm db:migrate` | Apply pending migrations (`prisma migrate deploy`) |
| `pnpm db:seed` | Create or repair the first admin |

## Environment variables

| Name | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string |
| `APP_URL` | yes | Public origin; base for auth callbacks and email links |
| `NEXT_PUBLIC_APP_NAME` | yes (build time) | Name shown in the UI and as the TOTP issuer |
| `BETTER_AUTH_SECRET` | yes | 32+ random characters (`openssl rand -base64 32`) |
| `SMTP_URL` | production | SMTP connection URL for verification and reset mail |
| `MAIL_FROM` | yes | Sender address for outgoing mail |
| `SEED_ADMIN_EMAIL` | seed only | Email of the first admin |
| `SEED_ADMIN_PASSWORD` | seed only | Password of the first admin (12+ characters) |

Server variables are validated on the first request, so `next build` runs without secrets; a missing value fails loudly at runtime.

## Deployment

```bash
docker build --build-arg NEXT_PUBLIC_APP_NAME="My App" -t next-prisma .
pnpm db:migrate                       # from CI or a release step, against the production DATABASE_URL
docker run -p 3000:3000 --env-file .env.production next-prisma
```

The image runs the standalone Next.js server as a non-root user. Run it behind a proxy that sets `X-Forwarded-For`, which the rate limiter keys on.

## Testing

`pnpm test` runs unit tests for the access rules, keyset pagination and error-message mapping. CI (`.github/workflows/next-prisma.yml` at the repository root) runs lint, typecheck, test and build on every change under `presets/next-prisma`.

## Modules

Each feature is catalogued with its files, dependencies, environment variables and entry points in [MODULES.md](./MODULES.md), so it can be lifted into another project on its own.

## License

MIT
