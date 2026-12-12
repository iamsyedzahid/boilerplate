# Modules

Catalog of the liftable modules in `presets/next-prisma`. Paths are relative to this folder. "Requires" lists other modules from this catalog; "Deps" lists npm packages with the pinned versions used here. Every module assumes the `@/*` -> `src/*` path alias.

## Index

| id | Purpose |
| --- | --- |
| `env` | Zod-validated environment, browser/server split |
| `messages` | Neutral user-facing error wording and auth error mapping |
| `server-log` | Structured server error logging |
| `db` | Prisma client singleton and schema |
| `pagination` | Keyset (created_at, id) cursor pagination |
| `authz` | Pure role and suspension access rules |
| `mail` | SMTP mail with development log fallback |
| `auth` | better-auth server, route handler and browser client |
| `guards` | Server-side `requireUser` / `requireAdmin` |
| `account-form` | One form for sign-in, sign-up, forgot and reset password, two-step sign-in |
| `account-security` | Device list, device sign-out, TOTP setup and removal |
| `admin` | Admin users table, role change, suspend, audit log |
| `seed` | Idempotent first-admin seed |
| `ci-docker` | Dockerfile and GitHub Actions workflow |

---

## env

- **Files:** `src/env/client.ts`, `src/env/server.ts`
- **Deps:** `zod@4.6.7`, `server-only@0.0.1`
- **Requires:** none
- **Env vars:** `NEXT_PUBLIC_APP_NAME` (client); `NODE_ENV`, `DATABASE_URL`, `APP_URL`, `BETTER_AUTH_SECRET`, `SMTP_URL`, `MAIL_FROM` (server)
- **Entry points:** `clientEnv` (object, parsed at import); `serverEnv(): ServerEnv` (parsed and cached on first call); type `ServerEnv`
- **Lift:** copy both files, edit the schemas to your variables. Keep reading each `NEXT_PUBLIC_*` by literal name in `client.ts` (Next.js only inlines literal references). `server.ts` must never be imported from a client component; `server-only` enforces that at build time.

## messages

- **Files:** `src/lib/messages.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none
- **Entry points:** `userMessages` (const record of strings); `authErrorMessage(error: { code?: string; status?: number } | null | undefined): UserMessage`; type `UserMessage`
- **Lift:** copy the file. Add codes to the `switch` as you enable more better-auth features; unknown codes always fall back to `userMessages.generic`, so server text is never shown to users.

## server-log

- **Files:** `src/server/log.ts`
- **Deps:** `server-only@0.0.1`
- **Requires:** none
- **Env vars:** none
- **Entry points:** `logServerError(scope: string, error: unknown, context?: Record<string, unknown>): void` (one JSON line to stderr)
- **Lift:** copy the file; swap `console.error` for your logger if needed.

## db

- **Files:** `src/server/db.ts`, `prisma/schema.prisma`, `prisma/migrations/**`
- **Deps:** `@prisma/client@6.19.3`, `prisma@6.19.3` (dev), `server-only@0.0.1`; `package.json` script `"postinstall": "prisma generate"`
- **Requires:** none
- **Env vars:** `DATABASE_URL`
- **Entry points:** `db` (PrismaClient). Models: `User`, `Session`, `Account`, `Verification`, `TwoFactor`, `RateLimit` (better-auth), `AuditLog` (admin). Enums: `Role`, `AuditAction`.
- **Lift:** copy `db.ts` and the models you need. The better-auth models must keep their field names; column names may be remapped. Migration `20261212000100_user_search` creates `pg_trgm` and the trigram indexes used by admin search; drop it and the two `gin_trgm_ops` indexes in `User` if you do not lift `admin`.

## pagination

- **Files:** `src/lib/pagination.ts`
- **Deps:** none (uses Node `Buffer`; server-side only in practice)
- **Requires:** none
- **Env vars:** none
- **Entry points:** `encodeCursor(cursor: Cursor): string`; `decodeCursor(raw): Cursor | null` (malformed input returns null); `afterCursor(cursor | null)` (Prisma `where` fragment); `keysetOrder` (Prisma `orderBy`, `createdAt desc, id desc`); `toPage(rows, pageSize): Page<T>`; types `Cursor`, `Page<T>`
- **Lift:** copy the file. Query with `where: afterCursor(decodeCursor(c))`, `orderBy: keysetOrder`, `take: pageSize + 1`, then `toPage(rows, pageSize)`. Add a `@@index([createdAt(sort: Desc), id(sort: Desc)])` on the model. Tests: `tests/pagination.test.ts`.

## authz

- **Files:** `src/lib/authz.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none
- **Entry points:** `checkAccess(user: AccessUser | null | undefined, required: Role): AccessResult`; `canManageUser(actorId, targetUserId): boolean`; types `Role`, `AccessUser`, `AccessResult`, `AccessDenial`
- **Lift:** copy the file; extend `rank` to add roles. Unknown roles fail closed. Tests: `tests/authz.test.ts`.

## mail

- **Files:** `src/server/mail.ts`
- **Deps:** `nodemailer@8.0.11`, `@types/nodemailer@8.0.2` (dev), `server-only@0.0.1`
- **Requires:** `env`
- **Env vars:** `SMTP_URL` (required in production by `env`), `MAIL_FROM`
- **Entry points:** `sendMail(mail: { to: string; subject: string; text: string }): Promise<void>`
- **Lift:** copy the file. Without `SMTP_URL` (development only) the message is printed to the server log instead of sent.

## auth

- **Files:** `src/server/auth.ts`, `src/app/api/auth/[...all]/route.ts`, `src/lib/auth-client.ts`
- **Deps:** `better-auth@1.7.30`, `next@16.5.1`, `react@19.3.1`
- **Requires:** `env`, `db` (models `User`, `Session`, `Account`, `Verification`, `TwoFactor`, `RateLimit`), `mail`, `server-log`
- **Env vars:** `APP_URL`, `BETTER_AUTH_SECRET`, `NEXT_PUBLIC_APP_NAME`, plus those of `mail` and `db`
- **Entry points:** `getAuth(): Auth` (lazy better-auth instance; `getAuth().api.*` on the server); type `Auth`; route handler `GET`/`POST` at `/api/auth/*`; `authClient` (browser, with `twoFactorClient`)
- **Behaviour:** email verification required (sent on sign-up and on unverified sign-in); 12-character minimum password; reset revokes sessions; `role` and `suspended` are `input: false` so clients cannot set them; a `session.create.before` hook refuses suspended users with code `ACCOUNT_SUSPENDED`; database-backed rate limits (`/sign-in/email` 5/min, `/sign-up/email` 3/min, `/request-password-reset` 3/5 min, `/reset-password` 5/5 min, `/send-verification-email` 3/5 min, TOTP and backup-code verify 5/min, everything else 100/min); mail is sent without awaiting so timing does not reveal account existence.
- **Lift:** copy the three files and the six models. Drop `twoFactor()` / `twoFactorClient()` and the `TwoFactor` model if you do not need two-step sign-in.

## guards

- **Files:** `src/server/guards.ts`
- **Deps:** `next@16.5.1`, `react@19.3.1`, `server-only@0.0.1`
- **Requires:** `auth`, `authz`
- **Env vars:** none beyond `auth`
- **Entry points:** `getSession()` (request-cached better-auth session or null); `requireUser(): Promise<SignedInUser>` (redirects to `/sign-in` when signed out or suspended); `requireAdmin(): Promise<SignedInUser>` (signed-out or suspended redirect to `/sign-in`, non-admins get `notFound()`); type `SignedInUser`
- **Lift:** copy the file. Call a guard at the top of every protected page, layout and server action; layouts and pages render in parallel, so a layout guard alone does not protect its pages.

## account-form

- **Files:** `src/components/account-form.tsx`, `src/components/sign-out-button.tsx`, `src/app/(entry)/sign-in/page.tsx`, `src/app/(entry)/sign-up/page.tsx`, `src/app/(entry)/forgot-password/page.tsx`, `src/app/(entry)/reset-password/page.tsx`, `src/app/(entry)/verify-email/page.tsx`
- **Deps:** `next@16.5.1`, `react@19.3.1`
- **Requires:** `auth` (client), `messages`, `env` (client)
- **Env vars:** `NEXT_PUBLIC_APP_NAME`
- **Entry points:** `<AccountForm mode="sign-in" | "sign-up" | "forgot-password" | "reset-password" token?: string />`; `<SignOutButton />`; routes `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password?token=`, `/verify-email`
- **Behaviour:** sign-in switches to a TOTP or backup-code step when better-auth returns `twoFactorRedirect`; forgot-password shows the same reply whether or not the account exists; successful sign-in goes to `/account`.
- **Lift:** copy the files; change the `/account` destination in `finishSignIn` and the callback paths (`/verify-email`, `/reset-password`) if your routes differ.

## account-security

- **Files:** `src/app/account/page.tsx`, `src/app/account/actions.ts`, `src/app/account/session-list.tsx`, `src/app/account/two-factor-settings.tsx`
- **Deps:** `next@16.5.1`, `react@19.3.1`, `zod@4.6.7`
- **Requires:** `auth`, `guards`, `db`, `messages`, `server-log`
- **Env vars:** none beyond `auth`
- **Entry points:** route `/account`; server action `revokeSessionAction(sessionId: string): Promise<{ error: string | null }>`; components `<SessionList sessions />`, `<TwoFactorSettings enabled />`
- **Behaviour:** session tokens never reach the browser; single-device sign-out runs on the server by session id scoped to the signed-in user; TOTP setup shows the key, setup link and backup codes, and turns on only after a valid code.
- **Lift:** copy the folder; requires the `twoFactor` plugin in `auth`.

## admin

- **Files:** `src/server/admin.ts`, `src/app/admin/layout.tsx`, `src/app/admin/page.tsx`, `src/app/admin/actions.ts`, `src/app/admin/users/page.tsx`, `src/app/admin/users/user-actions.tsx`, `src/app/admin/audit/page.tsx`
- **Deps:** `@prisma/client@6.19.3`, `next@16.5.1`, `react@19.3.1`, `zod@4.6.7`
- **Requires:** `db` (models `User`, `Session`, `AuditLog`; enums `Role`, `AuditAction`; migration `20261212000100_user_search`), `pagination`, `authz`, `guards`, `messages`, `server-log`
- **Env vars:** none beyond `db` and `auth`
- **Entry points:** `listUsers({ search?, cursor? }): Promise<Page<AdminUserRow>>`; `listAuditLogs({ cursor? }): Promise<Page<AuditRow>>`; `changeRole({ actorId, targetUserId, role, idempotencyKey })`; `setSuspended({ actorId, targetUserId, suspended, idempotencyKey })` (both return `{ ok: true } | { ok: false; reason: "self" | "not_found" }`); server actions `changeRoleAction`, `setSuspendedAction` (`useActionState` signature); `ADMIN_PAGE_SIZE` (25, hard limit); routes `/admin/users?q=&cursor=`, `/admin/audit?cursor=`
- **Behaviour:** each change and its audit row commit in one transaction; a repeated `idempotencyKey` is a no-op (including concurrent retries via the unique constraint); suspending deletes the user's sessions; admins cannot act on themselves; search is case-insensitive substring on email and name, served by trigram GIN indexes.
- **Lift:** copy the files, the `AuditLog` model and the search migration. Requires the `role` and `suspended` columns on `User`.

## seed

- **Files:** `prisma/seed.ts`; `package.json` `"prisma": { "seed": "tsx prisma/seed.ts" }`
- **Deps:** `tsx@4.23.15` (dev), `better-auth@1.7.30` (`better-auth/crypto`), `@prisma/client@6.19.3`, `zod@4.6.7`
- **Requires:** `db`
- **Env vars:** `DATABASE_URL`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`
- **Entry points:** `pnpm db:seed`
- **Lift:** copy the file and the `package.json` entry. Re-running upserts the admin and resets its password.

## ci-docker

- **Files:** `Dockerfile`, `.dockerignore`, `next.config.ts` (`output: "standalone"`), `../../.github/workflows/next-prisma.yml`
- **Deps:** Docker; GitHub Actions `actions/checkout@v4`, `pnpm/action-setup@v4`, `actions/setup-node@v4`
- **Requires:** none
- **Env vars:** build arg `NEXT_PUBLIC_APP_NAME`; runtime vars from `env`
- **Entry points:** `docker build`; workflow `next-prisma` (lint, typecheck, test, build)
- **Lift:** copy the files; in the workflow, change `working-directory` and the `paths` filters to your project folder. Migrations are not run by the image; run `prisma migrate deploy` as a release step.
