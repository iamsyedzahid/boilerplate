# Modules

Catalog of the liftable modules in `security`. Paths are relative to this folder. "Requires" lists other modules from this catalog (none do: every module stands alone); "Deps" lists npm packages with the pinned versions used here. No path alias is assumed; files have no local imports.

## Index

| id | Purpose |
| --- | --- |
| `input` | Bounded zod string/int/email helpers, prototype-pollution-safe JSON, strict form parsing |
| `sql` | `LIKE` wildcard escaping, identifier and fragment allowlists |
| `redirect` | Same-origin relative redirect paths |
| `html` | HTML escaping, safe link URLs, auto-escaping `html` template |
| `headers` | Nonce CSP, HSTS, Permissions-Policy, COOP/CORP and other response headers |
| `csrf` | Origin / Sec-Fetch-Site check for unsafe methods |
| `cookies` | `__Host-` session cookie builder and insecure-config check |
| `ratelimit` | Limiter interface, in-memory sliding window, Postgres sliding-window counter |
| `reauth` | Recent sign-in (and second factor) check for sensitive actions |
| `uploads` | Magic-byte sniffing, filename policy, polyglot and PDF action scan, object keys, download headers |
| `uploads-sharp` | Image re-encoding with a pixel limit |
| `secrets` | Env parsing that refuses public-prefixed secrets; client bundle scanner |
| `process` | Allowlisted `execFile` runner, never a shell |
| `lint` | Shareable ESLint flat config banning dangerous sinks |
| `ci` | GitHub Actions workflow for this folder |

---

## input

- **Files:** `src/input.ts`, `tests/input.test.ts`
- **Deps:** `zod@4.6.7`
- **Requires:** none
- **Env vars:** none
- **Runtimes:** Node, edge, Bun
- **Entry points:** `boundedText(max, { min?, multiline? })` (zod schema: NFC, trim, length-limited, refuses control/format/line-separator characters; multi-line keeps `\n` and `\t`, normalises CRLF); `emailAddress` (trimmed, lower-case, at most 254); `uuid`; `boundedInt(min, max)` (decimal strings only); `parseJsonSafe(text, { maxLength? })` (throws on `__proto__` / `constructor` / `prototype` at any depth, default limit 1 MiB); `parseJsonWith(schema, text, options?)`; `formToObject(form, { ignoreKeyPrefixes? })` (prototype-less object, null on repeated or polluting keys); `parseForm(schema, form, options?)`; `isPollutionKey(key)`; type `FormValue`
- **Behaviour:** pair with `z.strictObject` so unknown fields fail. Everything returns `null` or a failed parse instead of throwing at the caller, except `parseJsonSafe`, which throws `SyntaxError`.
- **Lift:** copy the file. Next.js server actions: pass `{ ignoreKeyPrefixes: ["$ACTION"] }`.

## sql

- **Files:** `src/sql.ts`, `tests/sql.test.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none
- **Runtimes:** Node, edge, Bun
- **Entry points:** `escapeLike(value, escapeChar = "\\")`; `containsPattern(value)`; `prefixPattern(value)`; `allowlisted(value, allowed)` (typed member or null); `allowlistedFragment(value, fragments)` (own keys only, so `__proto__` / `toString` are refused); `quoteIdentifier(name)` (lower snake_case only, throws otherwise)
- **Behaviour:** values are always bound as driver parameters; this module only handles wildcards and identifiers, which parameters cannot. Per-driver examples (pg, postgres.js, Prisma, Drizzle, Kysely) are in README.
- **Lift:** copy the file. Add `escape '\'` to `LIKE` / `ILIKE` on SQLite and SQL Server.

## redirect

- **Files:** `src/redirect.ts`, `tests/redirect.test.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none
- **Runtimes:** Node, edge, Bun
- **Entry points:** `safeRedirectPath(raw: unknown, fallback = "/"): string`; `MAX_REDIRECT_LENGTH` (2048)
- **Behaviour:** accepts only paths starting with one `/`. Rejects `//`, any backslash, schemes, control, format and line-separator characters, look-alike slashes (fullwidth, fraction, division), and the same in one to three rounds of percent-decoding; deeper or malformed encoding is refused. The URL-normalised result is checked again so dot segments cannot collapse into `//host`.
- **Lift:** copy the file. Use it for every `next`, `returnTo` or callback value read from a request.

## html

- **Files:** `src/html.ts`, `tests/html.test.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none
- **Runtimes:** Node, edge, Bun
- **Entry points:** `escapeHtml(value)` (`& < > " ' \``); `safeUrl(value): string | null` (absolute `http`, `https`, `mailto`, no credentials, at most 2048); `` html`...` `` tagged template returning `SafeHtml` (`.value`, `toString()`); `attrUrl(url): SafeHtml` (throws on unsafe URLs); `isSafeHtml(value)`; types `SafeHtml`, `HtmlValue`
- **Behaviour:** strings and numbers are escaped, `null` / `undefined` / booleans render empty, arrays are joined, nested `SafeHtml` is inserted as is. `SafeHtml` is branded with a module-private symbol, so look-alike objects are escaped.
- **Lift:** copy the file. Values go only in element text and double-quoted attributes.

## headers

- **Files:** `src/headers.ts`, `tests/headers.test.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none
- **Runtimes:** Node, edge, Bun (uses `crypto.getRandomValues`, `btoa`)
- **Entry points:** `createNonce()` (16 random bytes, base64); `contentSecurityPolicy({ nonce, dev?, extraSources?, frameAncestors?, upgradeInsecureRequests?, reportTo? })`; `permissionsPolicy(overrides?)`; `securityHeaders(options): Record<string, string>` (CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, COOP, CORP, `X-Permitted-Cross-Domain-Policies`); types `HeaderRecord`, `CspDirective`, `CspOptions`, `SecurityHeaderOptions`
- **Behaviour:** production CSP is `'nonce-…' 'strict-dynamic' 'self'` for scripts, nonce for styles, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`; dev adds `'unsafe-eval'`, inline styles and `ws:`. Every extra source, frame ancestor, nonce, report group and permission value is validated, so `;`, `,`, quotes and CR/LF throw `RangeError`.
- **Lift:** copy the file and add the adapter for your framework from README (Next.js middleware, Hono, Express, TanStack Start). Pass `upgradeInsecureRequests: false` on plain-http origins and `hsts: false` on hosts that may still need http.

## csrf

- **Files:** `src/csrf.ts`, `tests/csrf.test.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** the app's public origin (passed in, not read)
- **Runtimes:** Node, edge, Bun
- **Entry points:** `trustedOrigins(origins: string[]): ReadonlySet<string>` (normalised, throws on non-origins); `isTrustedRequest(request: { method, headers.get }, allowed): boolean`; type `RequestLike`
- **Behaviour:** GET / HEAD / OPTIONS pass. Other methods need an allowed `Origin`, or no `Origin` and `Sec-Fetch-Site: same-origin`. `Origin: null`, sibling subdomains, other schemes or ports, and requests with neither header are refused.
- **Lift:** copy the file; call it in middleware before any state-changing handler. Wrap Express requests as `{ method: req.method, headers: { get: (n) => req.get(n) ?? null } }`.

## cookies

- **Files:** `src/cookies.ts`, `tests/cookies.test.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none (pass `production` from your env module)
- **Runtimes:** Node, edge, Bun
- **Entry points:** `sessionCookie({ name, value, maxAgeSeconds?, sameSite?, production }): string` (a `Set-Cookie` value); `clearSessionCookie(name, production)`; `serializeCookie(options, production)`; `cookieProblems(options, production): string[]`; `assertSecureCookie(options, production)`; class `InsecureCookieError`; types `CookieOptions`, `SessionCookieOptions`, `SameSite`
- **Behaviour:** production session cookies are `__Host-name=value; Path=/; HttpOnly; Secure; SameSite=Lax`. Refuses non-token names, values needing encoding (CR/LF, `;`, `,`, spaces, quotes, non-ASCII), bad paths and domains, `SameSite=None` without `Secure`, broken `__Host-` / `__Secure-` prefix rules, and in production any cookie that is not `HttpOnly`, `Secure` and `Lax`/`Strict`.
- **Lift:** copy the file. Encode token values as base64url. Run `assertSecureCookie` at startup on cookie configs owned by your auth library.

## ratelimit

- **Files:** `src/ratelimit.ts`, `tests/ratelimit.test.ts`
- **Deps:** none (Postgres store takes your driver through a one-line adapter)
- **Requires:** none
- **Env vars:** none
- **Runtimes:** Node, edge, Bun
- **Entry points:** interface `RateLimiter { hit(key): Promise<RateLimitResult> }`; `memoryRateLimiter({ limit, windowMs, maxKeys?, now? })`; `postgresRateLimiter(run: SqlRunner, { limit, windowMs })`; SQL constants `postgresRateLimitSchema`, `postgresRateLimitQuery` (`$1` key, `$2` window seconds), `postgresRateLimitCleanup` (`$1` window seconds); types `RateLimitResult`, `RateLimitRule`, `RateLimitRow`, `SqlRunner`
- **Behaviour:** keys are 1-256 characters; windows at least one second. Memory store is an exact sliding log with least-recently-used eviction past `maxKeys` (default 10 000), single process only. Postgres store is a two-bucket sliding-window counter: one atomic `insert ... on conflict do update` per hit, primary key `(key, window_start)`, index on `window_start` for cleanup. Refused hits are counted, so hammering keeps a client blocked.
- **Lift:** copy the file. Apply `postgresRateLimitSchema` as a migration (tables need your project's usual grants or row-level security; only server code should touch it) and schedule `postgresRateLimitCleanup`.

## reauth

- **Files:** `src/reauth.ts`, `tests/reauth.test.ts`
- **Deps:** none
- **Requires:** none (build the reauth link with `redirect`'s `safeRedirectPath`)
- **Env vars:** none (pass the max age from your env module)
- **Runtimes:** Node, edge, Bun
- **Entry points:** `isRecentSignIn(signedInAt, { maxAgeMs, now?, clockSkewMs? }): boolean`; `authTimeFromClaims(claims): Date | null` (OIDC `auth_time`, ignores `iat`); `requireRecentSignIn({ signedInAt, secondFactor }, { maxAgeMs, requireSecondFactor, ... }): RecentSignInResult`
- **Behaviour:** null, invalid and too-far-future times (default skew 60 s) fail; a non-positive or non-finite `maxAgeMs` throws.
- **Lift:** copy the file. Check on the server for every credential, second-factor, session, export and deletion action, using the time of the last full sign-in.

## uploads

- **Files:** `src/uploads.ts`, `tests/uploads.test.ts`
- **Deps:** none
- **Requires:** none
- **Env vars:** none
- **Runtimes:** Node, edge, Bun (uses `crypto.randomUUID`)
- **Entry points:** `inspectUpload({ name, bytes }, { maxBytes, allowed }): UploadCheck` (`{ ok: true, type, mimeType }` or `{ ok: false, reason }` with reasons `empty`, `too_large`, `bad_name`, `unsupported_type`, `extension_mismatch`, `embedded_markup`, `active_content`); `sniffType(bytes)` (PNG, JPEG, WebP, GIF, PDF); `fileExtension(name)`; `randomObjectKey(type, prefix?)`; `downloadHeaders({ type, filename?, inline? })`; `mimeTypes`; types `FileType`, `UploadPolicy`, `UploadCheck`, `UploadProblem`, `DownloadOptions`
- **Behaviour:** type from leading bytes only; SVG and HTML are never accepted. Names need exactly one extension that matches the sniffed type, NFC, no control/format characters, separators, Windows-reserved characters or device names, and no leading/trailing spaces. Whole-file scan for `<script`, `<?php`, `<svg`, `<html`, `<iframe` and similar markers, and in PDFs for `/JavaScript`, `/JS`, `/Launch`, `/OpenAction`, `/AA`, `/EmbeddedFile`, `/XFA`, `/RichMedia` (hex-escaped names decoded, stream bodies skipped). Download headers set the sniffed type, `nosniff`, a sandboxing CSP, CORP, `private, no-store`, and an RFC 5987 filename; PDFs are always attachments.
- **Lift:** copy the file. Keep stored files in private storage under `randomObjectKey`; never use the uploaded name as a path.

## uploads-sharp

- **Files:** `src/uploads-sharp.ts`, `tests/uploads-sharp.test.ts`
- **Deps:** `sharp@0.35.6` (optional peer dependency; native, Node only)
- **Requires:** none (run `uploads` first)
- **Env vars:** none
- **Runtimes:** Node
- **Entry points:** `reencodeImage(bytes, { maxInputPixels, width, height, fit?, quality? }): Promise<Uint8Array>` (WebP)
- **Behaviour:** refuses inputs over `maxInputPixels` before decoding, fails on corrupt data, applies EXIF orientation, drops all metadata and appended bytes, keeps the first frame of animations.
- **Lift:** copy the file and add `sharp@0.35.6`. Run it in a job worker if uploads are frequent or large.

## secrets

- **Files:** `src/secrets.ts`, `src/secrets-scan.ts`, `tests/secrets.test.ts`
- **Deps:** `zod@4.6.7` (`secrets.ts`)
- **Requires:** none
- **Env vars:** the variables you list
- **Runtimes:** `secrets.ts` Node, edge, Bun; `secrets-scan.ts` Node (runs as a script on Node 23.6+, or 22.6+ with `--experimental-strip-types`)
- **Entry points:** `parseEnv(schema, source, { allowPublic? })` (throws `EnvError` naming variables, never values); `publicSecretNames(names, options?)`; `isPublicName(name)`; `looksSecret(name)`; `publicPrefixes`; `scanBundle(dir, { NAME: value | undefined }): Promise<Finding[]>`; CLI `node src/secrets-scan.ts <dir> NAME...` (exit 1 on findings, 2 on usage)
- **Behaviour:** secret-looking means the name contains SECRET, TOKEN, PASSWORD, PRIVATE, CREDENTIAL, SERVICE_ROLE, API_KEY, ACCESS_KEY, SIGNING, WEBHOOK, DATABASE_URL, DSN, SMTP_URL, ENCRYPTION, SALT or similar. The scanner walks text assets (`.js`, `.mjs`, `.html`, `.css`, `.map`, `.json` and others), skips symlinks, matches raw and JSON-escaped values of at least 8 characters, and whole-word names.
- **Lift:** copy the files. Run the scan in CI after the client build, with production secrets in the job environment.

## process

- **Files:** `src/process.ts`, `tests/process.test.ts`
- **Deps:** none (`node:child_process`)
- **Requires:** none
- **Env vars:** none
- **Runtimes:** Node, Bun
- **Entry points:** `commandRunner({ name: "/absolute/path" })` returning `run(name, args, { timeoutMs?, maxOutputBytes?, cwd? }): Promise<{ stdout, stderr }>`; `positional(value)`; class `CommandRefusedError`
- **Behaviour:** binaries must be absolute paths and not `.bat` / `.cmd`; unknown names, NUL bytes and non-string arguments are refused. Runs `execFile` with `shell: false`, an empty environment, `windowsHide`, a 10 s default timeout and a 1 MiB default output cap; failures reject with `code`, `stdout` and `stderr`.
- **Lift:** copy the file as `process.ts` (the `lint` exception matches that name).

## lint

- **Files:** `src/lint.mjs`, `tests/lint.test.ts`, `eslint.config.mjs` (this folder's own use of it)
- **Deps:** `eslint@10.16.0` (peer, already in any linted project; works on 9.22+ too); the example and tests use `typescript-eslint@8.75.0` as parser
- **Requires:** none
- **Env vars:** none
- **Entry points:** default export, a flat-config array: `export default [...yourConfig, ...security]`
- **Lint rules:** `no-eval`, `no-implied-eval`, `no-new-func`, `no-script-url`; `child_process` imports, requires and dynamic imports (allowed in `**/process.ts`); `dangerouslySetInnerHTML` (JSX and object property); assignment to `innerHTML` / `outerHTML`; `insertAdjacentHTML`, `createContextualFragment`, `document.write` / `writeln`; `$queryRawUnsafe` / `$executeRawUnsafe`; `localStorage` / `sessionStorage` as globals or on `window` / `globalThis`. `tests/lint.test.ts` proves each one fires and that safe equivalents pass.
- **Lift:** copy `lint.mjs` (plain JavaScript with `@ts-check`, so no TypeScript loader is needed) and spread it last in your config. Declare runtime globals so `no-implied-eval` resolves timers.

## ci

- **Files:** `../.github/workflows/security.yml`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `vitest.config.ts`, `eslint.config.mjs`
- **Deps:** `typescript@5.9.3`, `vitest@5.1.2`, `@types/node@26.6.11`, `eslint@10.16.0`, `typescript-eslint@8.75.0`, `sharp@0.35.6` (dev, for `uploads-sharp` tests); GitHub Actions `actions/checkout@v4`, `pnpm/action-setup@v4`, `actions/setup-node@v4`
- **Requires:** none
- **Env vars:** none
- **Entry points:** workflow `security` (path-filtered to `security/**`: frozen install, `pnpm audit --audit-level high`, lint, typecheck, test); `tests/runtime-neutral.test.ts` fails if a runtime-neutral module imports `node:*`, uses `Buffer` or `process.*`, or imports anything but `zod`
- **Lift:** copy the workflow and change `working-directory` and the `paths` filters to your folder.
