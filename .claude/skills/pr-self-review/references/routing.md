# Routing: changed file → skills

A file gets the skills of **every** row it matches. Deleted files count too: something may still
depend on them.

## Frontend scope

| Changed files | Skill |
|---------------|-------|
| `client/src/**/*.{ts,tsx}`, except `client/src/vendor/**` | `frontend-architecture` |
| Components and hooks: `client/src/**/*.tsx`, `client/src/lib/hooks/**`, any `use*.ts` | `react-best-practices` |
| `client/src/app/**`, `client/next.config.mjs` | `next-best-practices` |
| `client/**/*.test.{ts,tsx}`, `client/src/test/**` | `react-testing-library` |

## Backend scope

| Changed files | Skill |
|---------------|-------|
| `server/src/**/*.ts`, `server/test/**`, `reviewer-core/**/*.ts` | `onion-architecture` |
| `server/src/**/routes.ts`, `server/src/app.ts`, `server/src/server.ts` | `fastify-best-practices` |
| `server/src/**/repository.ts`, `server/src/**/repository/**`, `server/src/db/**` | `drizzle-orm-patterns` |
| `server/src/db/schema/**`, new `server/src/db/migrations/*.sql` | `postgresql-table-design` |

## By content, in the scope of the file's package

| The diff touches | Skill |
|------------------|-------|
| A Zod schema, `.parse` / `.safeParse`, or `*/src/vendor/shared/**` | `zod` |
| `tsconfig*.json`, generics or conditional types, `any`, `as` casts, `@ts-ignore` / `@ts-expect-error` | `typescript-expert` |

## Security scope, any package

| Changed files | Skill |
|---------------|-------|
| `routes.ts`, `server/src/app.ts`, `server/src/adapters/**`, `server/src/platform/**` | `security` |
| `.env.example`, `docker-compose.yml`, `.github/workflows/**`, `scripts/**`, `package.json` | `security` |
| `client/src/lib/api.ts`, `client/next.config.mjs`, `dangerouslySetInnerHTML`, URLs built from data | `security` |
| Any other file where the diff handles outside input, secrets, auth, raw SQL, file paths, processes or LLM input and output | `security` |

## Never used for review

`pr-self-review`, `engineering-insights`, `mermaid-diagram`: they describe workflows, not code rules.

## Files without a skill

Docs, skills, translations, styles, `e2e/**` and anything else that matches no row: list them in the
report as not covered. Do not stretch an unrelated skill to fit them.

## When rules disagree

1. `AGENTS.md` of the part, and the docs it points to.
2. `onion-architecture` and `frontend-architecture`.
3. Library skills.

Library skills are generic. `security` shows Express, MongoDB and JWT: apply the principle to Fastify
and Drizzle, not the sample. Next.js here is 15.5, so rules for version 16 do not apply.
