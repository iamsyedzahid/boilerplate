<div align="center">

# boilerplate

**Production-grade starters for the parts every app needs, and nobody should write twice.**

Sign-up, sign-in, two-step verification, sessions, roles, secure uploads and an audited admin portal in two stacks, plus a standalone security kit for any TypeScript project. Every part ships a module catalog that coding agents can read.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![next-prisma](https://github.com/iamsyedzahid/boilerplate/actions/workflows/next-prisma.yml/badge.svg)](https://github.com/iamsyedzahid/boilerplate/actions/workflows/next-prisma.yml)
[![supabase-tanstack](https://github.com/iamsyedzahid/boilerplate/actions/workflows/supabase-tanstack.yml/badge.svg)](https://github.com/iamsyedzahid/boilerplate/actions/workflows/supabase-tanstack.yml)
[![security](https://github.com/iamsyedzahid/boilerplate/actions/workflows/security.yml/badge.svg)](https://github.com/iamsyedzahid/boilerplate/actions/workflows/security.yml)
[![CodeQL](https://github.com/iamsyedzahid/boilerplate/actions/workflows/codeql.yml/badge.svg)](https://github.com/iamsyedzahid/boilerplate/actions/workflows/codeql.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

[Presets](#presets) · [Security kit](#security-kit) · [Quick start](#quick-start) · [What's inside](#whats-inside) · [Principles](#engineering-principles) · [For agents](#for-ai-agents) · [Contributing](#contributing)

</div>

---

## Presets

| | [`next-prisma`](presets/next-prisma) | [`supabase-tanstack`](presets/supabase-tanstack) |
| --- | --- | --- |
| **Web** | Next.js 16 (App Router) | TanStack Start |
| **Mobile** | n/a | Expo (shared rules) |
| **Auth** | better-auth | Supabase Auth |
| **Data** | Prisma + PostgreSQL | PostgreSQL with row-level security |
| **Access control** | Server guards on every page and action | Enforced in the database (RLS, restrictive policies) |
| **Package manager** | pnpm | Bun workspaces |
| **Choose it when** | You run your own Node API and database | You want security enforced in the database and a mobile app |

## Security kit

[`security/`](security) holds 13 single-file TypeScript modules with 497 adversarial tests. It is framework-agnostic, runs in Node, edge runtimes and Bun, and needs only zod. Copy only the modules you need.

| Module | Stops |
| --- | --- |
| `input` | Unknown keys, oversized strings, prototype pollution, duplicate form fields |
| `sql` | `LIKE` wildcard injection and unsafe dynamic identifiers |
| `redirect` | Open redirects: `//`, `\`, schemes, encoded and control-character tricks |
| `html` | XSS in HTML emails and `javascript:` URLs |
| `headers` | Missing CSP with nonces, HSTS, `nosniff`, framing, Permissions-Policy, COOP/CORP |
| `csrf` | Cross-site writes (Origin and `Sec-Fetch-Site`) |
| `cookies` | Session cookies without `__Host-`, HttpOnly, Secure or SameSite |
| `ratelimit` | Brute force (in-memory or Postgres sliding window) |
| `reauth` | Sensitive actions on a stale session |
| `uploads` | Fake extensions, `.png.exe`, SVG/HTML, polyglots, oversized files, path traversal; optional re-encode |
| `secrets` | Secrets behind `NEXT_PUBLIC_`/`VITE_`/`EXPO_PUBLIC_`, and secrets leaked into built bundles |
| `process` | Shell injection: `execFile` with an allowlisted binary and argument array only |
| `lint` | Shared ESLint bans on `eval`, `new Function`, `child_process`, HTML sinks, raw SQL and token storage |

## Quick start

```bash
git clone https://github.com/iamsyedzahid/boilerplate.git
cp -r boilerplate/presets/next-prisma my-app      # or presets/supabase-tanstack
cd my-app
```

Then follow that preset's README. Each one starts in under five commands.

## What's inside

| Capability | next-prisma | supabase-tanstack |
| --- | :---: | :---: |
| Sign-up, sign-in and sign-out from one shared account form | ✓ | ✓ |
| Email verification and password reset | ✓ | ✓ |
| TOTP two-step verification | ✓ with backup codes | ✓ enforced in the database |
| Session list and revoke | ✓ | ✓ |
| Recent-sign-in check for sensitive actions | n/a | ✓ |
| Roles checked on the server or in the database | ✓ | ✓ |
| Admin users table with search and keyset pagination | ✓ | ✓ |
| Role change, suspend and reinstate, written to an audit log, safe to retry | ✓ | ✓ |
| Suspension ends live sessions immediately | ✓ | ✓ |
| Rate-limited auth and account routes | ✓ | ✓ (Auth limits and a Postgres limiter) |
| Account deletion that cascades correctly | n/a | ✓ (tested) |
| QR code for two-step setup, drawn locally | ✓ | ✓ |
| Recent sign-in for email, password, two-step, sessions and admin actions | ✓ | ✓ |
| Strict input schemas, safe redirects, parameterised SQL only | ✓ | ✓ |
| Nonce CSP, HSTS, `nosniff`, frame and origin checks on writes | ✓ | ✓ |
| Avatar uploads: magic bytes, re-encoding, random names, private storage | ✓ | ✓ (storage policies tested) |
| Lint bans on `eval`, shell, raw SQL and untrusted HTML | ✓ | ✓ (web and mobile) |
| Session in the phone's secure storage | n/a | ✓ |
| Typed env validation, with only public variables reaching the client | ✓ | ✓ |
| Neutral user-facing errors, with the cause logged on the server | ✓ | ✓ |
| Tests | 134 unit tests | 109 unit tests and 32 database security tests |
| CI | Audit, lint, types, tests, build | Audit, lint, types, tests, build, migrations, database security tests |

## Engineering principles

Every module in this repo is held to these rules.

- **Access is enforced where it cannot be bypassed:** in server guards or the database, never by hiding a button.
- **Lists never use OFFSET.** They use keyset cursors on `(created_at, id)` with a hard page limit.
- **Every filter, order and foreign key is indexed.** Queries select only the columns they show.
- **Retryable writes are idempotent**, and admin changes commit in the same transaction as their audit row.
- **Errors are neutral to users and specific in logs.** None are swallowed.
- **There is no fake UI:** no placeholders, TODO stubs or simulated success.
- **Input is never trusted:** nothing a user sends can run as SQL, shell, script or HTML, and lint rules make the dangerous APIs impossible to reach for.
- **Dependencies are pinned and kept current:** Dependabot opens weekly grouped updates, CI fails on any high-severity advisory, and CodeQL scans every push.

## For AI agents

Each preset and the security kit ship a `MODULES.md`: a precise catalog of every module, giving its files, dependencies, env vars, migrations, entry points and how to lift it out alone. Agents can take one module, such as the admin portal, without reading the whole repo.

Pair it with **[harvest](https://github.com/iamsyedzahid/harvest-skill)**, the agent skill that reads these catalogs (or scans any other repo) and transplants the smallest correct slice into your project. `harvest audit` checks a project against 35 security controls and fills each gap from the security kit. Every part of this repo audits with zero risky lines.

## Repository layout

```
.
├── .github/                  # CI per part (path-filtered), CodeQL, Dependabot
├── security/                 # README.md · MODULES.md · src/ · tests/
├── presets/
│   ├── next-prisma/          # README.md · MODULES.md · src/ · prisma/ · tests/
│   └── supabase-tanstack/    # README.md · MODULES.md · apps/ · packages/ · supabase/
├── SECURITY.md
└── LICENSE
```

## Contributing

Issues and pull requests are welcome. A change must keep every rule in [Engineering principles](#engineering-principles), pass its preset's CI, and update that preset's `MODULES.md` when it adds or moves a module.

## Security

Report vulnerabilities privately through GitHub Security Advisories, not public issues. See [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE) © 2026 Syed Zahid Hussain
