# security

**A framework-agnostic security kit you copy, not install.** Thirteen small TypeScript modules for the parts of web security every project gets wrong at least once: input, redirects, HTML, headers, CSRF, cookies, rate limits, re-authentication, uploads, secrets, child processes and lint rules.

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Node 22.13+](https://img.shields.io/badge/node-%3E%3D22.13-339933)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Runtimes](https://img.shields.io/badge/runtimes-Node%20%7C%20edge%20%7C%20Bun-555)
![Dependencies](https://img.shields.io/badge/runtime%20deps-zod-8a2be2)

## Why

Most security bugs in web apps are not exotic. They are a redirect that accepts `/%2F%2Fevil.example`, an upload named `photo.png.exe`, a `LIKE` search where `%` matches every row, a cookie without `HttpOnly`, a `VITE_` variable holding a secret key. Each fix is small, but it has to be right in every edge case, and it has to be written again in every project.

This kit holds those fixes once, with the adversarial tests that prove them. Every module is:

- **One file, usable alone.** No module imports another. Copy `src/redirect.ts` and nothing else comes with it.
- **Framework-agnostic.** Functions take strings, bytes, `FormData` or a `{ method, headers.get }` request and return plain values. Adapters for common frameworks are a few lines, shown below.
- **Runtime-neutral where possible.** Eleven modules use only web-standard globals and run in Node 20+, edge runtimes and Bun; a test enforces it. Developing the kit itself (ESLint 10, Vitest 5) needs Node 22.13+. Three files are Node-only by nature (`process.ts`, `secrets-scan.ts`, `uploads-sharp.ts`).
- **Fail-closed.** Anything unexpected returns `null`, the fallback, or a refusal reason; nothing is "probably fine".

It is copied, not published: `package.json` is `"private": true`. Lift the files you need into your project (by hand, or with an AI agent using the harvest skill and [MODULES.md](MODULES.md)).

## Modules

| Module | File | What it stops |
| --- | --- | --- |
| input | `src/input.ts` | Unbounded strings, invisible and bidi characters, prototype pollution through JSON or `FormData`, duplicate form keys, loose number coercion |
| sql | `src/sql.ts` | `LIKE` wildcard injection, request values used as identifiers |
| redirect | `src/redirect.ts` | Open redirects: `//host`, `/\host`, schemes, single to triple encoding, control and look-alike characters, dot-segment collapse |
| html | `src/html.ts` | XSS in emails and server-rendered HTML, `javascript:` and credential-bearing links |
| headers | `src/headers.ts` | Script injection (nonce CSP), clickjacking, MIME sniffing, referrer leaks, unused powerful features, cross-origin window and resource attacks, header injection through config |
| csrf | `src/csrf.ts` | Cross-site form posts and fetches riding on cookies |
| cookies | `src/cookies.ts` | Session cookies readable by script, sent over http, sent cross-site, overwritten by subdomains, or split by CRLF |
| ratelimit | `src/ratelimit.ts` | Credential stuffing, enumeration and request floods (memory or Postgres store) |
| reauth | `src/reauth.ts` | A stolen long-lived session changing email, password or second factor |
| uploads | `src/uploads.ts` | Type spoofing, `.png.exe`, traversal, polyglot images with `<script>` or `<?php`, SVG, active PDFs, oversize files, guessable keys, unsafe downloads |
| uploads-sharp | `src/uploads-sharp.ts` | Anything the byte scan missed (re-encoding drops metadata and appended data), decompression bombs |
| secrets | `src/secrets.ts`, `src/secrets-scan.ts` | Secrets in `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_` / `PUBLIC_` variables, secret values shipped in a client bundle, values echoed in startup errors |
| process | `src/process.ts` | Shell injection, argument injection, PATH hijacking, secret leakage to child processes, runaway commands |
| lint | `src/lint.mjs` | `eval`, `new Function`, string timers, `javascript:` URLs, `child_process` outside `process.ts`, `dangerouslySetInnerHTML`, `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `document.write`, `$queryRawUnsafe` / `$executeRawUnsafe`, tokens in `localStorage` / `sessionStorage` |

## Quick start

```sh
cp security/src/redirect.ts src/lib/security/redirect.ts
```

```ts
import { safeRedirectPath } from "@/lib/security/redirect";

const next = safeRedirectPath(url.searchParams.get("next"), "/home");
return Response.redirect(new URL(next, url.origin), 303);
```

Copy the matching test file from `tests/` too, so the guarantees stay checked in your project. To work on the kit itself:

```sh
cd security
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test
```

## Usage

### input

```ts
import { z } from "zod";
import { boundedInt, boundedText, emailAddress, parseForm, parseJsonWith } from "./input";

const schema = z.strictObject({
  title: boundedText(120, { min: 1 }),
  body: boundedText(5000, { multiline: true }),
  email: emailAddress,
  page: boundedInt(1, 1000),
});

const data = parseForm(schema, await request.formData()); // null on repeated, polluting or unknown keys
const json = parseJsonWith(schema, await request.text(), { maxLength: 64 * 1024 });
```

`boundedText` trims, NFC-normalises and refuses control, format (bidi, zero-width) and line-separator characters. Next.js server actions add `$ACTION_*` fields: pass `{ ignoreKeyPrefixes: ["$ACTION"] }`.

### sql

Values are always bound as parameters; this module covers the two things parameters cannot.

```ts
import { allowlistedFragment, containsPattern } from "./sql";

const order = allowlistedFragment(params.sort, { newest: "created_at desc, id desc", title: "title asc, id asc" }) ?? "created_at desc, id desc";
```

| Driver | Bound value with wildcard escaping | Identifier from a request |
| --- | --- | --- |
| pg | `pool.query("select id from posts where title ilike $1 escape '\\' order by " + order + " limit 20", [containsPattern(q)])` | `order` from `allowlistedFragment` only |
| postgres.js | ``sql`select id from posts where title ilike ${containsPattern(q)} escape '\\'` `` | ``sql`order by ${sql(column)}` `` after `allowlisted(column, columns)` |
| Prisma | ``db.$queryRaw`select id from "Post" where title ilike ${containsPattern(q)} escape '\\'` `` | `Prisma.raw(order)` only for an allowlisted fragment; `$queryRawUnsafe` is a lint error |
| Drizzle | `ilike(posts.title, containsPattern(q))` | Map the allowlisted key to a column object: `{ newest: posts.createdAt }` |
| Kysely | `.where("title", "ilike", containsPattern(q))` | `sql.ref(column)` after `allowlisted(column, columns)` |

Postgres and MySQL treat backslash as the default `LIKE` escape, so the `escape '\'` clause is explicit rather than required there; SQLite and SQL Server have no default and need it. `quoteIdentifier` quotes an already-allowlisted snake_case name (for reserved words such as `user`) and refuses anything else.

### redirect

```ts
const target = safeRedirectPath(searchParams.get("next"), "/");
```

Returns a normalised same-origin path or the fallback. A literal `%` that is not valid percent-encoding (`/100%`) is refused rather than guessed at.

### html

```ts
import { attrUrl, html } from "./html";

const body = html`
  <p>Hello ${user.name},</p>
  <p><a href="${attrUrl(resetUrl)}">Reset your password</a></p>
  <ul>${items.map((item) => html`<li>${item.title}</li>`)}</ul>
`.value;
```

Every interpolated string is escaped; nested `html` results are not escaped twice. Put values only in element text and in double-quoted attributes. `attrUrl` throws for anything but absolute `http`, `https` and `mailto` URLs without credentials.

### headers

```ts
import { createNonce, securityHeaders } from "./headers";

const nonce = createNonce();
const headers = securityHeaders({ nonce, dev: !production, upgradeInsecureRequests: https });
```

The framework must put the same nonce on every script tag it renders. Extra sources are validated, so a stray `;`, `,` or newline throws instead of opening the policy:

```ts
securityHeaders({ nonce, extraSources: { "img-src": ["https://images.example"] }, permissions: { camera: "self" } });
```

**Next.js middleware** (`middleware.ts`; in Next 16 the file is `proxy.ts` and the export is `proxy`):

```ts
import { NextResponse, type NextRequest } from "next/server";
import { createNonce, securityHeaders } from "@/lib/security/headers";

export function middleware(request: NextRequest) {
  const nonce = createNonce();
  const headers = securityHeaders({ nonce, dev: process.env.NODE_ENV !== "production" });
  // Next reads the nonce from the request's CSP header and applies it to its own scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", headers["Content-Security-Policy"] ?? "");
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}
```

**Hono:**

```ts
app.use(async (c, next) => {
  const nonce = createNonce();
  c.set("nonce", nonce);
  await next();
  for (const [name, value] of Object.entries(securityHeaders({ nonce }))) c.header(name, value);
});
```

**Express:**

```ts
app.use((req, res, next) => {
  res.locals.nonce = createNonce();
  res.set(securityHeaders({ nonce: res.locals.nonce }));
  next();
});
```

**TanStack Start** (global request middleware):

```ts
import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeaders } from "@tanstack/react-start/server";

export const securityHeadersMiddleware = createMiddleware().server(({ next }) => {
  const nonce = createNonce();
  setResponseHeaders(new Headers(securityHeaders({ nonce })));
  return next({ context: { nonce } });
});
```

### csrf

```ts
import { isTrustedRequest, trustedOrigins } from "./csrf";

const allowed = trustedOrigins([appOrigin]);
if (!isTrustedRequest(request, allowed)) return new Response("Forbidden", { status: 403 });
```

`request` is a Fetch `Request` or anything with `method` and `headers.get`. For Express: `{ method: req.method, headers: { get: (name) => req.get(name) ?? null } }`. GET, HEAD and OPTIONS pass unchecked, so they must never change state. Clients that send neither `Origin` nor `Sec-Fetch-Site` are refused; use token authentication for non-browser clients.

### cookies

```ts
import { clearSessionCookie, sessionCookie } from "./cookies";

response.headers.append("Set-Cookie", sessionCookie({ name: "session", value: token, maxAgeSeconds: 60 * 60 * 24 * 7, production }));
response.headers.append("Set-Cookie", clearSessionCookie("session", production));
```

In production the name gets the `__Host-` prefix and the cookie is `HttpOnly; Secure; SameSite=Lax; Path=/` with no `Domain`. `assertSecureCookie` and `cookieProblems` check a cookie config built by another library and list every problem at once.

### ratelimit

```ts
import { memoryRateLimiter, postgresRateLimiter, postgresRateLimitSchema } from "./ratelimit";

const limiter = production
  ? postgresRateLimiter((text, values) => pool.query(text, values).then((r) => r.rows), { limit: 5, windowMs: 60_000 })
  : memoryRateLimiter({ limit: 5, windowMs: 60_000 });

const result = await limiter.hit(`sign-in:${email}`);
if (!result.allowed) return new Response("Too many attempts", { status: 429, headers: { "Retry-After": String(Math.ceil(result.retryAfterMs / 1000)) } });
```

The memory limiter is exact but per process. The Postgres limiter is a two-bucket sliding-window counter: one atomic upsert per hit, two rows per key. Apply `postgresRateLimitSchema` as a migration and run `postgresRateLimitCleanup` from a scheduled job. Limit by account as well as by IP, since IPs are shared and cheap to rotate.

### reauth

```ts
import { authTimeFromClaims, requireRecentSignIn } from "./reauth";

const check = requireRecentSignIn(
  { signedInAt: session.createdAt, secondFactor: session.secondFactorVerified },
  { maxAgeMs: 10 * 60_000, requireSecondFactor: user.twoFactorEnabled },
);
if (!check.ok) return redirect(`/reauth?next=${encodeURIComponent(safeRedirectPath(path))}`);
```

The time must record a full sign-in, never a token refresh. For OIDC tokens use `authTimeFromClaims(claims)`.

### uploads

```ts
import { downloadHeaders, inspectUpload, randomObjectKey } from "./uploads";

const bytes = new Uint8Array(await file.arrayBuffer());
const check = inspectUpload({ name: file.name, bytes }, { maxBytes: 5 * 1024 * 1024, allowed: ["png", "jpeg", "webp"] });
if (!check.ok) return Response.json({ error: check.reason }, { status: 400 });
const key = randomObjectKey(check.type, [userId, "avatars"]);
// ...store, then serve with:
new Response(stored, { headers: downloadHeaders({ type: check.type, inline: true }) });
```

Enforce the size limit before buffering too (proxy or framework body limit); `inspectUpload` sees bytes already in memory. The byte scan catches markup and PDF actions in plain view; it cannot see inside compressed streams, which is why PDFs are always served as sandboxed attachments and images should be re-encoded:

```ts
import { reencodeImage } from "./uploads-sharp"; // needs sharp@0.35.6, Node only

const safe = await reencodeImage(bytes, { maxInputPixels: 4096 * 4096, width: 512, height: 512, fit: "cover" });
```

### secrets

```ts
import { z } from "zod";
import { parseEnv } from "./secrets";

export const env = parseEnv(
  z.object({ VITE_APP_NAME: z.string(), SESSION_SECRET: z.string().min(32) }),
  process.env,
);
```

Throws at startup if a secret-looking name has a public prefix, and names (never prints) invalid variables. Public-by-design keys go in `{ allowPublic: ["VITE_MAPS_API_KEY"] }`.

After building, scan the client output for secret names and values (values come from the environment and are never printed):

```sh
node src/secrets-scan.ts dist/client SESSION_SECRET DATABASE_URL     # Node 23.6+
node --experimental-strip-types src/secrets-scan.ts dist/client ...  # Node 22.6+
```

Exit code 1 lists `file: NAME (value|name)` for each hit.

### process

```ts
import { commandRunner, positional } from "./process";

const run = commandRunner({ ffprobe: "/usr/bin/ffprobe" });
const { stdout } = await run("ffprobe", ["-v", "error", "-show_format", "-of", "json", positional(path)], { timeoutMs: 5000 });
```

Only names fixed at startup may run, as absolute paths, through `execFile` with `shell: false`, an empty environment, a timeout and an output cap. `positional` refuses values starting with `-`. Prefer a library, or a job worker away from the web process, before reaching for this.

### lint

```js
// eslint.config.mjs (ESLint 9.22+ or 10)
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import security from "./src/lib/security/lint.mjs";

export default defineConfig(tseslint.configs.recommended, security);
```

Rules only; bring your own parser. The `child_process` ban is lifted for files named `process.ts`. Declare your runtime's globals (`globals.browser`, `globals.node`) so `no-implied-eval` can resolve `setTimeout`.

## OWASP Top 10 (2025) mapping

| OWASP category | Modules |
| --- | --- |
| A01 Broken Access Control | csrf, redirect, uploads (`randomObjectKey`, private download headers), reauth |
| A02 Security Misconfiguration | headers, cookies, secrets |
| A03 Software Supply Chain Failures | pinned versions, frozen lockfile and `pnpm audit` in CI, a single runtime dependency |
| A04 Cryptographic Failures | cookies (`Secure`, `__Host-`), headers (HSTS), secrets (no secrets in client bundles) |
| A05 Injection | input, sql, html, process, lint, headers (CSP, header-injection checks) |
| A06 Insecure Design | ratelimit, reauth, uploads (re-encoding) |
| A07 Authentication Failures | ratelimit, reauth, cookies |
| A08 Software or Data Integrity Failures | input (prototype pollution), uploads (type and content checks) |
| A09 Logging and Alerting Failures | secrets (errors name variables, never values) |
| A10 Mishandling of Exceptional Conditions | every module fails closed; process (timeouts, output caps) |

## What it does not cover

- **Authorization.** Who may read or change which record is your domain logic, enforced on the server or in the database (for example row-level security). Nothing here knows your data model.
- **Authentication.** Password hashing, sessions, second factors, OAuth and account recovery belong to a maintained auth library. `reauth` and `cookies` only check what that library produced.
- **Malware scanning.** Upload checks refuse wrong types and embedded markup; they do not detect malicious-but-valid images or PDFs. Use a scanner for that.
- **Distributed denial of service.** `ratelimit` protects endpoints from abuse; volumetric attacks need a network-level provider.
- **Output encoding beyond HTML text and quoted attributes.** Values inside `<script>`, `<style>`, URLs built by concatenation, CSS or JSON-in-HTML need their own encoders.
- **Secrets management.** `secrets` stops leaks into client code; storing, rotating and auditing secrets is your platform's job.
- **Server-side request forgery.** Fetching user-supplied URLs needs an egress allowlist and DNS-rebinding protection, which this kit does not provide.

## License

MIT, like the rest of this repository.
