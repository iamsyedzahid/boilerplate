# next-prisma

A Next.js App Router starter with Prisma, better-auth, two-step sign-in and a server-guarded admin portal.

## Features

- Email and password sign-up, sign-in and sign-out, with required email verification
- Password reset by emailed link; other sessions are signed out on reset
- Optional TOTP two-step verification with backup codes; setup shows a locally drawn QR code and the key for manual entry
- Recent sign-in required (default 10 minutes, with the second factor when on) for password, email, two-step, device and admin changes
- Profile picture upload with byte-level type checks and re-encoding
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
| Database | PostgreSQL 14+ via Prisma 7 (`@prisma/adapter-pg` driver adapter) |
| Validation | Zod 4 |
| Mail | Nodemailer 10 over SMTP |
| Images | sharp 0.35 (re-encoding uploads), qrcode 1.5 (TOTP setup) |
| Tests | Vitest 5 |
| Package manager | pnpm 9 |

## Prerequisites

- Node.js 22.12 or newer (required by Vitest 5)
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
prisma.config.ts           Prisma CLI config: schema, migrations, seed, DATABASE_URL (loads .env)
prisma/
  schema.prisma            models, enums and indexes
  migrations/              SQL migrations (applied with pnpm db:migrate)
  seed.ts                  creates or repairs the first admin
src/
  generated/prisma/        Prisma client, generated on install (git-ignored)
  env/client.ts            NEXT_PUBLIC_* schema (browser-safe)
  env/server.ts            server-only schema, parsed on first use
  lib/                     framework-free logic shared by client and server
    authz.ts               role and suspension rules
    pagination.ts          keyset cursor helpers (validated decoding)
    messages.ts            neutral user-facing wording
    input.ts               strict form parsing, prototype-pollution guard
    safe-redirect.ts       same-origin redirect paths only
    reauth.ts              recent sign-in rule and gated auth paths
    security-headers.ts    CSP, static headers, origin check
    qr.ts                  QR code drawn locally as an SVG path
    auth-client.ts         better-auth browser client
  server/                  server-only modules
    auth.ts                better-auth instance
    guards.ts              requireUser / requireAdmin
    admin.ts               user and audit queries, audited admin writes
    reauth.ts              hasRecentSignIn() for server actions
    uploads.ts             upload checks, re-encoding, private file storage
    email-templates.ts     escaped HTML and text email bodies
    db.ts  log.ts  mail.ts
  proxy.ts                 per-request CSP nonce and cross-origin mutation check
  components/              AccountForm, SignOutButton, FormError, QrCode
  app/
    (entry)/               sign-in, sign-up, forgot-password, reset-password, verify-email, reauth
    account/               profile picture, devices and two-step settings
    admin/                 users, audit log, server actions
    api/auth/[...all]/     better-auth route handler
    api/avatars/[key]/     serves stored avatars with safe headers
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
| `REAUTH_MAX_AGE_MINUTES` | no (default 10) | Minutes a sign-in counts as recent for sensitive actions (1-60) |
| `UPLOAD_DIR` | no (default `storage/uploads`) | Private, writable directory for uploaded files, outside `public/` |
| `SEED_ADMIN_EMAIL` | seed only | Email of the first admin |
| `SEED_ADMIN_PASSWORD` | seed only | Password of the first admin (12+ characters) |

Server variables are validated on the first request, so `next build` runs without secrets; a missing value fails loudly at runtime.

## Deployment

```bash
docker build --build-arg NEXT_PUBLIC_APP_NAME="My App" -t next-prisma .
pnpm db:migrate                       # from CI or a release step, against the production DATABASE_URL
docker run -p 3000:3000 --env-file .env.production next-prisma
```

The image runs the standalone Next.js server as a non-root user. Run it behind a proxy that sets `X-Forwarded-For`, which the rate limiter keys on. Mount a volume at `/app/storage` so uploaded avatars survive a new release. `APP_URL` must be the exact public origin (scheme, host and port): cookies get the `__Host-` prefix and `Secure` flag only when it is https, and every POST whose `Origin` differs from it is refused.

## Security

Each protection is enforced on the server, at the route or action, never only in the UI.

| Protection | How | Enforced in |
| --- | --- | --- |
| TOTP setup without third parties | QR drawn locally from the otpauth URI as SVG elements; key shown for manual entry | `src/lib/qr.ts`, `src/components/qr-code.tsx`, `src/app/account/two-factor-settings.tsx` |
| Recent sign-in for sensitive actions | Session must be younger than `REAUTH_MAX_AGE_MINUTES`; sessions are only minted by password plus second factor (verification links do not sign in) | `src/lib/reauth.ts`, hook in `src/server/auth.ts` (better-auth routes), `src/server/reauth.ts` (server actions), `src/app/(entry)/reauth/page.tsx` |
| Strict input at every boundary | Zod strict objects with trims, length limits and enums; repeated and `__proto__`/`constructor`/`prototype` keys refused | `src/lib/input.ts`, `src/app/account/actions.ts`, `src/app/admin/actions.ts`, `src/server/admin.ts` (`adminListQuery`) |
| Validated cursors | Length cap, pollution-safe JSON, zod tuple of ISO date and id | `src/lib/pagination.ts` |
| No open redirects | Only same-origin relative paths; `//`, `\`, control characters and absolute URLs fall back to `/account` | `src/lib/safe-redirect.ts` |
| Parameterised SQL only | `$queryRawUnsafe` / `$executeRawUnsafe` banned | `eslint.config.mjs` |
| No shell, eval or `new Function` | `child_process` imports and requires, `eval`, implied eval and `new Function` banned | `eslint.config.mjs` |
| No untrusted HTML | `dangerouslySetInnerHTML` banned; email bodies escape every value and allow only http(s) links | `eslint.config.mjs`, `src/server/email-templates.ts` |
| Session cookies | `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` with the `__Host-` prefix on https | `src/server/auth.ts` (`advanced`) |
| No tokens in browser storage or URLs | `localStorage` / `sessionStorage` banned; session ids, never tokens, reach the page | `eslint.config.mjs`, `src/app/account/actions.ts` |
| CSRF | better-auth `trustedOrigins` = `APP_URL`; proxy refuses non-GET requests whose `Origin` (or `Sec-Fetch-Site`) is not same-origin; Next.js server action origin check | `src/server/auth.ts`, `src/proxy.ts`, `src/lib/security-headers.ts` |
| Content Security Policy | Per-request nonce, `strict-dynamic`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri` and `form-action 'self'` | `src/proxy.ts`, `src/lib/security-headers.ts` |
| Static security headers | HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`, COOP | `next.config.ts`, `src/lib/security-headers.ts` |
| Server code stays on the server | `import "server-only"` in every server module, route and action file (tested) | `src/server/*`, `src/app/**/actions.ts`, `src/app/api/**/route.ts`, `tests/source-policy.test.ts` |
| No secrets in the browser | Only `NEXT_PUBLIC_*` reach the bundle; test fails if one looks like a secret | `src/env/client.ts`, `tests/source-policy.test.ts` |
| Safe uploads | 2 MiB cap; type from magic bytes only; one dot and matching extension; SVG, HTML and markup-carrying polyglots refused; re-encoded to 512px WebP with metadata dropped; uuid file names; private directory; served with fixed `Content-Type`, `nosniff`, `Content-Disposition` and a sandbox CSP; keys validated so paths cannot escape | `src/server/uploads.ts`, `src/app/account/actions.ts`, `src/app/api/avatars/[key]/route.ts` |
| Vulnerable dependencies | `pnpm audit --audit-level high` in CI with a frozen lockfile; `pnpm.overrides` lifts Prisma's transitive `effect` to a patched release | `.github/workflows/next-prisma.yml`, `package.json` |

## Testing

`pnpm test` runs unit tests for the access rules, keyset pagination, error-message mapping and every protection in the Security table: open-redirect attempts, strict form parsing and prototype pollution, recent sign-in, CSP and origin checks, escaped email with a `<script>` payload, uploads (fake PNG with PHP, `.png.exe`, SVG with script, oversized files, metadata stripping, path traversal), the security lint rules and the server-only boundary. CI (`.github/workflows/next-prisma.yml` at the repository root) runs a frozen install, `pnpm audit --audit-level high`, lint, typecheck, test and build on every change under `presets/next-prisma`.

## Modules

Each feature is catalogued with its files, dependencies, environment variables and entry points in [MODULES.md](./MODULES.md), so it can be lifted into another project on its own.

## License

MIT
