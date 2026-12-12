<div align="center">

# boilerplate

**Production-grade starters for the parts every app needs, and nobody should write twice.**

Sign-up, sign-in, two-step verification, sessions, roles and an audited admin portal, built to the same security and scale rules in two stacks, with a module catalog that coding agents can read.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![next-prisma](https://github.com/iamsyedzahid/boilerplate/actions/workflows/next-prisma.yml/badge.svg)](https://github.com/iamsyedzahid/boilerplate/actions/workflows/next-prisma.yml)
[![supabase-tanstack](https://github.com/iamsyedzahid/boilerplate/actions/workflows/supabase-tanstack.yml/badge.svg)](https://github.com/iamsyedzahid/boilerplate/actions/workflows/supabase-tanstack.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

[Presets](#presets) · [Quick start](#quick-start) · [What's inside](#whats-inside) · [Principles](#engineering-principles) · [For agents](#for-ai-agents) · [Contributing](#contributing)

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
| Rate-limited auth routes | ✓ | ✓ (Supabase Auth) |
| Account deletion that cascades correctly | n/a | ✓ (tested) |
| Typed env validation, with only public variables reaching the client | ✓ | ✓ |
| Neutral user-facing errors, with the cause logged on the server | ✓ | ✓ |
| Tests | Unit (guards, pagination, errors) | Unit and database security suite |
| CI | Lint, types, tests, build, Docker | Lint, types, tests, build, migrations, security tests |

## Engineering principles

Every module in this repo is held to these rules.

- **Access is enforced where it cannot be bypassed:** in server guards or the database, never by hiding a button.
- **Lists never use OFFSET.** They use keyset cursors on `(created_at, id)` with a hard page limit.
- **Every filter, order and foreign key is indexed.** Queries select only the columns they show.
- **Retryable writes are idempotent**, and admin changes commit in the same transaction as their audit row.
- **Errors are neutral to users and specific in logs.** None are swallowed.
- **There is no fake UI:** no placeholders, TODO stubs or simulated success.
- **Dependencies are pinned.** No `@latest`.

## For AI agents

Each preset ships a `MODULES.md`: a precise catalog of every module, giving its files, dependencies, env vars, migrations, entry points and how to lift it out alone. Agents can take one module, such as the admin portal, without reading the whole repo.

Pair it with **[harvest](https://github.com/iamsyedzahid/harvest-skill)**, the agent skill that reads these catalogs (or scans any other repo) and transplants the smallest correct slice into your project.

## Repository layout

```
.
├── .github/workflows/        # one CI workflow per preset, path-filtered
├── presets/
│   ├── next-prisma/          # README.md · MODULES.md · src/ · prisma/ · tests/
│   └── supabase-tanstack/    # README.md · MODULES.md · apps/ · packages/ · supabase/
└── LICENSE
```

## Contributing

Issues and pull requests are welcome. A change must keep every rule in [Engineering principles](#engineering-principles), pass its preset's CI, and update that preset's `MODULES.md` when it adds or moves a module.

## Security

Report vulnerabilities privately through GitHub Security Advisories, not public issues.

## Licence

[MIT](LICENSE) © 2026 Syed Zahid Hussain
