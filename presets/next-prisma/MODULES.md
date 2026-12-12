# Modules

Catalog of the liftable modules in `presets/next-prisma`. Paths are relative to this folder. "Requires" lists other modules from this catalog; "Deps" lists npm packages with the pinned versions used here. Every module assumes the `@/*` -> `src/*` path alias.

## Index

| id | Purpose |
| --- | --- |
| `env` | Zod-validated environment, browser/server split |
| `messages` | Neutral user-facing error wording and auth error mapping |
| `server-log` | Structured server error logging |
| `db` | Prisma client singleton and schema |
| `input-validation` | Strict form parsing, prototype-pollution guard, same-origin redirects |
| `pagination` | Keyset (created_at, id) cursor pagination |
| `authz` | Pure role and suspension access rules |
| `mail` | SMTP mail with development log fallback |
| `auth` | better-auth server, route handler and browser client |
| `guards` | Server-side `requireUser` / `requireAdmin` |
| `reauth` | Recent sign-in (with second factor) for sensitive actions |
| `security-headers` | Nonce CSP, static security headers, cross-origin mutation check |
| `uploads` | Avatar upload: byte-level type checks, re-encoding, private storage, safe serving |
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
- **Env vars:** `NEXT_PUBLIC_APP_NAME` (client); `NODE_ENV`, `DATABASE_URL`, `APP_URL`, `BETTER_AUTH_SECRET`, `SMTP_URL`, `MAIL_FROM`, `REAUTH_MAX_AGE_MINUTES`, `UPLOAD_DIR` (server)
- **Entry points:** `clientEnv` (object, parsed at import); `serverEnv(): ServerEnv` (parsed and cached on first call); type `ServerEnv`
- **Lift:** copy both files, edit the schemas to your variables. Keep reading each `NEXT_PUBLIC_*` by literal name in `client.ts` (Next.js only inlines literal references). `server.ts` must never be imported from a client component; `server-only` enforces that at build time. `tests/source-policy.test.ts` fails if a `NEXT_PUBLIC_*` name looks like a secret.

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

- **Files:** `src/server/db.ts`, `prisma.config.ts`, `prisma/schema.prisma`, `prisma/migrations/**`; the client is generated into `src/generated/prisma` (git-ignored) and imported from `@/generated/prisma/client`
- **Deps:** `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `prisma@7.10.1` (dev), `dotenv@18.0.10` (dev, loads `.env` for the Prisma CLI), `server-only@0.0.1`; `package.json` `"type": "module"` and script `"postinstall": "prisma generate"`
- **Requires:** none
- **Env vars:** `DATABASE_URL`
- **Entry points:** `db` (PrismaClient); raw SQL only through the `$queryRaw` / `$executeRaw` tagged templates (the `Unsafe` variants are lint errors). Models: `User`, `Session`, `Account`, `Verification`, `TwoFactor`, `RateLimit` (better-auth), `AuditLog` (admin). Enums: `Role`, `AuditAction`.
- **Lift:** copy `db.ts`, `prisma.config.ts` and the models you need; ignore `src/generated` in git. The better-auth models must keep their field names; column names may be remapped. Migration `20261212000100_user_search` creates `pg_trgm` and the trigram indexes used by admin search; drop it and the two `gin_trgm_ops` indexes in `User` if you do not lift `admin`. Migration `20261212000200_avatar_key` adds `User.avatarKey` for `uploads`.

## input-validation

- **Files:** `src/lib/input.ts`, `src/lib/safe-redirect.ts`, `tests/input.test.ts`, `tests/safe-redirect.test.ts`
- **Deps:** `zod@4.6.7`
- **Requires:** none
- **Env vars:** none
- **Entry points:** `parseForm(schema, form: FormData): T | null` (refuses repeated keys and `__proto__` / `constructor` / `prototype`, skips Next.js `$ACTION_*` fields, then `safeParse`); `formToObject(form)`; `isPollutionKey(key)`; `parseJsonWithoutPollution(text)` (throws on a polluting key at any depth); `safeRedirectPath(raw, fallback = "/account")` (same-origin relative path or the fallback)
- **Behaviour:** pair `parseForm` with `z.strictObject` and trimmed, length-limited, enum fields so unexpected input fails closed. Redirect targets reject absolute URLs, `//host`, backslashes and control characters, then are re-parsed to confirm the origin.
- **Lift:** copy the two files. Use `parseForm` in every server action and `safeRedirectPath` for every `next`/callback value read from a request.

## pagination

- **Files:** `src/lib/pagination.ts`
- **Deps:** `zod@4.6.7` (uses Node `Buffer`; server-side only in practice)
- **Requires:** `input-validation`
- **Env vars:** none
- **Entry points:** `encodeCursor(cursor: Cursor): string`; `decodeCursor(raw): Cursor | null` (over 200 characters, polluting keys, a non-ISO date or an id outside `[A-Za-z0-9_-]{1,64}` return null); `afterCursor(cursor | null)` (Prisma `where` fragment); `keysetOrder` (Prisma `orderBy`, `createdAt desc, id desc`); `toPage(rows, pageSize): Page<T>`; types `Cursor`, `Page<T>`
- **Lift:** copy the file. Query with `where: afterCursor(decodeCursor(c))`, `orderBy: keysetOrder`, `take: pageSize + 1`, then `toPage(rows, pageSize)`. Add a `@@index([createdAt(sort: Desc), id(sort: Desc)])` on the model. Tests: `tests/pagination.test.ts`.

## authz

- **Files:** `src/lib/authz.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none
- **Entry points:** `checkAccess(user: AccessUser | null | undefined, required: Role): AccessResult`; `canManageUser(actorId, targetUserId): boolean`; types `Role`, `AccessUser`, `AccessResult`, `AccessDenial`
- **Lift:** copy the file; extend `rank` to add roles. Unknown roles fail closed. Tests: `tests/authz.test.ts`.

## mail

- **Files:** `src/server/mail.ts`, `src/server/email-templates.ts`, `tests/email-templates.test.ts`
- **Deps:** `nodemailer@10.6.6` (ships its own types), `server-only@0.0.1`
- **Requires:** `env`
- **Env vars:** `SMTP_URL` (required in production by `env`), `MAIL_FROM`
- **Entry points:** `sendMail(mail: { to; subject; text; html }): Promise<void>`; `actionEmail({ subject, recipientName, intro, actionLabel, url }): EmailContent` (text and HTML bodies); `escapeHtml(value)`
- **Behaviour:** every value interpolated into the HTML body is escaped, and only http(s) links are accepted, so a name like `<script>` arrives as text.
- **Lift:** copy both files. Without `SMTP_URL` (development only) the message is printed to the server log instead of sent.

## auth

- **Files:** `src/server/auth.ts`, `src/app/api/auth/[...all]/route.ts`, `src/lib/auth-client.ts`
- **Deps:** `better-auth@1.7.30`, `next@16.5.1`, `react@19.3.1`
- **Requires:** `env`, `db` (models `User`, `Session`, `Account`, `Verification`, `TwoFactor`, `RateLimit`), `mail`, `server-log`, `reauth` (`src/lib/reauth.ts`)
- **Env vars:** `APP_URL`, `BETTER_AUTH_SECRET`, `NEXT_PUBLIC_APP_NAME`, plus those of `mail` and `db`
- **Entry points:** `getAuth(): Auth` (lazy better-auth instance; `getAuth().api.*` on the server); type `Auth`; route handler `GET`/`POST` at `/api/auth/*`; `authClient` (browser, with `twoFactorClient`)
- **Behaviour:** email verification required (sent on sign-up and on unverified sign-in), and a verification link does not sign in; `trustedOrigins` is the `APP_URL` origin; cookies are `HttpOnly`, `SameSite=Lax`, `Path=/`, and on an https `APP_URL` `Secure` with the `__Host-` prefix (better-auth's `__Secure-` prefix is turned off so the two do not stack); a `hooks.before` middleware answers `REAUTH_REQUIRED` (403) on the paths in `sensitiveAuthPaths` when the session is not a recent sign-in, and `session.freshAge` uses the same window; 12-character minimum password; reset revokes sessions; `role` and `suspended` are `input: false` so clients cannot set them; a `session.create.before` hook refuses suspended users with code `ACCOUNT_SUSPENDED`; database-backed rate limits (`/sign-in/email` 5/min, `/sign-up/email` 3/min, `/request-password-reset` 3/5 min, `/reset-password` 5/5 min, `/send-verification-email` 3/5 min, TOTP and backup-code verify 5/min, everything else 100/min); mail is sent without awaiting so timing does not reveal account existence.
- **Lift:** copy the three files and the six models. Drop `twoFactor()` / `twoFactorClient()` and the `TwoFactor` model if you do not need two-step sign-in.

## guards

- **Files:** `src/server/guards.ts`
- **Deps:** `next@16.5.1`, `react@19.3.1`, `server-only@0.0.1`
- **Requires:** `auth`, `authz`
- **Env vars:** none beyond `auth`
- **Entry points:** `getSession()` (request-cached better-auth session or null); `requireUser(): Promise<SignedInUser>` (redirects to `/sign-in` when signed out or suspended); `requireAdmin(): Promise<SignedInUser>` (signed-out or suspended redirect to `/sign-in`, non-admins get `notFound()`); type `SignedInUser`
- **Lift:** copy the file. Call a guard at the top of every protected page, layout and server action; layouts and pages render in parallel, so a layout guard alone does not protect its pages.

## reauth

- **Files:** `src/lib/reauth.ts`, `src/server/reauth.ts`, `src/app/(entry)/reauth/page.tsx`, `src/components/form-error.tsx`, `tests/reauth.test.ts`
- **Deps:** `next@16.5.1`, `react@19.3.1`, `zod@4.6.7`, `server-only@0.0.1`
- **Requires:** `env`, `guards`, `auth` (the hook), `account-form` (mode `reauth`), `account-security` (`revokeSessionAction`), `input-validation`, `messages`
- **Env vars:** `REAUTH_MAX_AGE_MINUTES` (1-60, default 10)
- **Entry points:** `isRecentSignIn(sessionCreatedAt, maxAgeMinutes, now?)`; `sensitiveAuthPaths` (better-auth paths gated by the hook: change email or password, delete user, revoke sessions, enable or disable two-step, backup codes, TOTP URI); `reauthPath(next)`; `hasRecentSignIn(): Promise<boolean>` (server actions); route `/reauth?next=`; `<FormError message returnTo />` (adds a "Sign in again" link for `userMessages.reauthRequired`)
- **Behaviour:** a sign-in is recent while the session is younger than the window. Sessions are created only by password sign-in plus TOTP or a backup code when two-step is on, and better-auth keeps `createdAt` when it rotates a session, so a young session proves a recent full sign-in. `/reauth` reuses `AccountForm` with the email fixed, then ends the replaced session so the device list stays one row per device, and returns to the validated `next` path. Admin role change and suspension, and single-device sign-out, check `hasRecentSignIn()` after their role guard.
- **Lift:** copy the files, add the `hooks.before` block and `freshAge` from `src/server/auth.ts`, and call `hasRecentSignIn()` in each sensitive server action.

## security-headers

- **Files:** `src/lib/security-headers.ts`, `src/proxy.ts`, `next.config.ts` (`headers()`), `tests/security-headers.test.ts`
- **Deps:** `next@16.5.1`
- **Requires:** none
- **Env vars:** `APP_URL` (read directly in the proxy), `NODE_ENV`
- **Entry points:** `contentSecurityPolicy(nonce, { dev, https })`; `staticSecurityHeaders`; `isTrustedRequest({ method, origin, secFetchSite, appOrigin })`; Next.js proxy `proxy(request)`
- **Behaviour:** the proxy refuses (403) any non-GET/HEAD/OPTIONS request whose `Origin` is not the `APP_URL` origin, or that has no `Origin` and no `Sec-Fetch-Site: same-origin`. Page responses get a per-request nonce CSP (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `img-src 'self'`; `upgrade-insecure-requests` on https; `unsafe-eval` and inline styles only in development). `/api/*` responses keep their own headers. All responses get HSTS, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`. Nonces need dynamic rendering, which every page here already uses.
- **Lift:** copy the three files. Add any third-party origin you load to the matching directive.

## uploads

- **Files:** `src/server/uploads.ts`, `src/app/account/actions.ts` (`uploadAvatarAction`), `src/app/account/avatar-form.tsx`, `src/app/api/avatars/[key]/route.ts`, `prisma/migrations/20261212000200_avatar_key`, `tests/uploads.test.ts`
- **Deps:** `sharp@0.35.6`, `zod@4.6.7`, `server-only@0.0.1`; `next.config.ts` `experimental.serverActions.bodySizeLimit: "3mb"`
- **Requires:** `env`, `db` (`User.avatarKey`), `guards`, `input-validation`, `messages`, `server-log`
- **Env vars:** `UPLOAD_DIR` (default `storage/uploads`, relative to the working directory)
- **Entry points:** `inspectUpload({ name, bytes }): UploadCheck`; `detectImageType(bytes)`; `reencodeAvatar(bytes): Promise<Buffer>`; `writeAvatar(image, root?)`, `readAvatar(key, root?)`, `deleteAvatar(key, root?)`, `avatarFilePath(root, key)`; `avatarKeySchema`; `MAX_UPLOAD_BYTES` (2 MiB); server action `uploadAvatarAction`; route `GET /api/avatars/{uuid}` (signed-in only)
- **Behaviour:** refuses empty or oversized files, names with more than one dot, path or control characters (`me.png.exe`, `me.php.png`, `../x.png`), any type not identified as PNG, JPEG or WebP by its magic bytes (SVG and HTML included), an extension that does not match the bytes, and files containing markup markers (`<?php`, `<script`, `<html`, `<svg`, ...). Accepted images are decoded with a pixel limit and re-encoded to a 512px WebP without metadata, so smuggled chunks and EXIF are gone. Files are written with `wx` under a server-generated uuid in the private directory (never `public/`); keys are validated as uuids and the resolved path must stay inside the directory. The route serves `image/webp` with `nosniff`, `Content-Disposition: inline; filename="avatar.webp"`, `Content-Security-Policy: default-src 'none'; sandbox` and `Cross-Origin-Resource-Policy: same-origin`. The key is stored in `User.avatarKey`, apart from better-auth's client-writable `image`.
- **Lift:** copy the files and the migration; point `UPLOAD_DIR` at a persistent private volume (the Dockerfile creates `/app/storage`). Swap the read/write/delete functions for object storage if you run more than one instance.

## account-form

- **Files:** `src/components/account-form.tsx`, `src/components/sign-out-button.tsx`, `src/app/(entry)/sign-in/page.tsx`, `src/app/(entry)/sign-up/page.tsx`, `src/app/(entry)/forgot-password/page.tsx`, `src/app/(entry)/reset-password/page.tsx`, `src/app/(entry)/verify-email/page.tsx`
- **Deps:** `next@16.5.1`, `react@19.3.1`
- **Requires:** `auth` (client), `messages`, `env` (client)
- **Env vars:** `NEXT_PUBLIC_APP_NAME`
- **Entry points:** `<AccountForm mode="sign-in" | "reauth" | "sign-up" | "forgot-password" | "reset-password" token? next? email? endPreviousSession? />`; `<SignOutButton />`; routes `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password?token=`, `/verify-email`
- **Behaviour:** sign-in switches to a TOTP or backup-code step when better-auth returns `twoFactorRedirect`; forgot-password shows the same reply whether or not the account exists; successful sign-in goes to `next` (validated by the page with `safeRedirectPath`, default `/account`); `reauth` mode fixes the email and calls `endPreviousSession` before redirecting.
- **Lift:** copy the files; change the default `next` and the callback paths (`/verify-email`, `/reset-password`) if your routes differ.

## account-security

- **Files:** `src/app/account/page.tsx`, `src/app/account/actions.ts`, `src/app/account/session-list.tsx`, `src/app/account/two-factor-settings.tsx`, `src/lib/qr.ts`, `src/components/qr-code.tsx`, `tests/qr.test.ts`
- **Deps:** `next@16.5.1`, `react@19.3.1`, `zod@4.6.7`, `qrcode@1.5.4`, `@types/qrcode@1.5.6` (dev)
- **Requires:** `auth`, `guards`, `db`, `messages`, `server-log`, `reauth`, `input-validation`, `uploads` (avatar section)
- **Env vars:** none beyond `auth`
- **Entry points:** route `/account`; server action `revokeSessionAction(sessionId: string): Promise<ActionState>`; `qrPath(text): { size; path }`; components `<SessionList sessions />`, `<TwoFactorSettings enabled />`, `<QrCode value label />`
- **Behaviour:** session tokens never reach the browser; single-device sign-out runs on the server by session id scoped to the signed-in user; TOTP setup shows a QR code drawn in the browser from the otpauth URI (the secret is never sent to an image service), plus the key and setup link for manual entry and the backup codes, and turns on only after a valid code. Revoking devices and enabling or disabling two-step need a recent sign-in.
- **Lift:** copy the folder; requires the `twoFactor` plugin in `auth`.

## admin

- **Files:** `src/server/admin.ts`, `src/app/admin/layout.tsx`, `src/app/admin/page.tsx`, `src/app/admin/actions.ts`, `src/app/admin/users/page.tsx`, `src/app/admin/users/user-actions.tsx`, `src/app/admin/audit/page.tsx`
- **Deps:** `@prisma/client@7.10.1`, `next@16.5.1`, `react@19.3.1`, `zod@4.6.7`
- **Requires:** `db` (models `User`, `Session`, `AuditLog`; enums `Role`, `AuditAction`; migration `20261212000100_user_search`), `pagination`, `authz`, `guards`, `messages`, `server-log`, `reauth`, `input-validation`
- **Env vars:** none beyond `db` and `auth`
- **Entry points:** `listUsers({ search?, cursor? }): Promise<Page<AdminUserRow>>`; `listAuditLogs({ cursor? }): Promise<Page<AuditRow>>`; `changeRole({ actorId, targetUserId, role, idempotencyKey })`; `setSuspended({ actorId, targetUserId, suspended, idempotencyKey })` (both return `{ ok: true } | { ok: false; reason: "self" | "not_found" }`); server actions `changeRoleAction`, `setSuspendedAction` (`useActionState` signature); `ADMIN_PAGE_SIZE` (25, hard limit); `adminListQuery` (zod schema for `q` and `cursor`); routes `/admin/users?q=&cursor=`, `/admin/audit?cursor=`
- **Behaviour:** action input is a strict schema parsed with `parseForm`; role change and suspension need a recent sign-in; each change and its audit row commit in one transaction; a repeated `idempotencyKey` is a no-op (including concurrent retries via the unique constraint); suspending deletes the user's sessions; admins cannot act on themselves; search is case-insensitive substring on email and name, served by trigram GIN indexes.
- **Lift:** copy the files, the `AuditLog` model and the search migration. Requires the `role` and `suspended` columns on `User`.

## seed

- **Files:** `prisma/seed.ts`; `migrations.seed` in `prisma.config.ts`
- **Deps:** `tsx@4.23.15` (dev), `better-auth@1.7.30` (`better-auth/crypto`), `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `zod@4.6.7`
- **Requires:** `db`
- **Env vars:** `DATABASE_URL`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`
- **Entry points:** `pnpm db:seed`
- **Lift:** copy the file and the `migrations.seed` entry. Re-running upserts the admin and resets its password.

## ci-docker

- **Files:** `Dockerfile`, `.dockerignore`, `next.config.ts` (`output: "standalone"`), `eslint.config.mjs`, `../../.github/workflows/next-prisma.yml`, `tests/lint-rules.test.ts`, `tests/source-policy.test.ts`
- **Deps:** Docker; GitHub Actions `actions/checkout@v4`, `pnpm/action-setup@v4`, `actions/setup-node@v4`
- **Requires:** none
- **Env vars:** build arg `NEXT_PUBLIC_APP_NAME`; runtime vars from `env`
- **Entry points:** `docker build` (creates `/app/storage` as a volume owned by the runtime user); workflow `next-prisma` (frozen install, `pnpm audit --audit-level high`, lint, typecheck, test, build); `package.json` `pnpm.overrides` pins Prisma's transitive `effect@3.22.6` to a patched release
- **Lint rules:** `react/no-danger` and a `dangerouslySetInnerHTML` selector, `no-eval`, `no-implied-eval`, `no-new-func`, `child_process` imports, requires and dynamic imports, `$queryRawUnsafe` / `$executeRawUnsafe`, and `localStorage` / `sessionStorage`; `tests/lint-rules.test.ts` proves each one fires
- **Lift:** copy the files; in the workflow, change `working-directory` and the `paths` filters to your project folder. Migrations are not run by the image; run `prisma migrate deploy` as a release step.
