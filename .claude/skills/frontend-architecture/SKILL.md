---
name: frontend-architecture
description: Decides where frontend code lives and how it is split in React and Next.js (App Router) apps. Use BEFORE creating, moving, extracting, splitting or reviewing frontend files, even if nobody says "architecture" - a new component, page, layout, hook, query, helper, util, constant or type; business logic sitting in JSX or in a page; a file that has grown too big; code that a second feature now needs; a "use client" boundary; a folder structure or barrel/index.ts question; or anyone asking "where should this go?". Includes the DevDigest client/ profile. Not for backend code (see onion-architecture), state, effects and memoization rules (react-best-practices), Next.js file and API syntax (next-best-practices) or writing tests (react-testing-library).
license: MIT
metadata:
  version: "1.1.1"
  author: DevDigest
  created: "2026-12-18"
  updated: "2026-12-18"
  category: frontend-architecture
  scope: client
  tags: react, nextjs, app-router, project-structure, colocation, business-logic, typescript
---

# Frontend Architecture (React and Next.js)

**The one rule: keep code as close as possible to where it is used, and move it outward only
when a real second user appears.** Nearby code is easy to find, change and delete together.

Project conventions win over this skill. Look at neighbouring files and the project docs first;
a consistent codebase is worth more than a theoretically better folder name.

## Read next

| When | Read |
|------|------|
| Working in DevDigest `client/` | [references/devdigest.md](references/devdigest.md) - always, it overrides the defaults below |
| Placing a constant, helper, hook, type or `index.ts` | [references/placement.md](references/placement.md) |
| A component or page contains rules, calculations or fetching | [references/business-logic.md](references/business-logic.md) |
| Adding a route, layout, provider, `"use client"` or data access in Next.js | [references/nextjs.md](references/nextjs.md) |

Sources and the reasoning behind each choice are in [README.md](README.md), for humans.

## Where does this code go?

First decide **what it is**:

1. Computes or decides something from values it already has → a **pure function**, no React.
2. Needs React state, effects or other hooks → a **custom hook**.
3. Talks to a server → the **data layer** (API client + query hook), never a component body.
4. Renders → a **component**.
5. A fixed value with a meaning → a **named constant**.
6. Differs per environment → **config**, read in one module.

Then decide **how far it is used**:

| Used by | Put it |
|---------|--------|
| One component | In its file, or its folder once it has several files |
| Several components of one feature or route | The closest folder they share |
| Two or more features | The shared layer, in a file named after its topic |
| Any project, no domain knowledge | `utils`/`lib`, or a library that already does it |

Do not skip levels: "someone may need this later" is not a second user.

## Layers and imports

```
shared (ui, lib, hooks)  →  features / route folders  →  pages (routing, composition)
```

Code may import only from the left. This keeps shared code reusable and features deletable.

- Shared code never imports from a feature or a route. If it needs something from there, move that
  thing to shared, or pass it in as a prop or argument.
- Features do not import each other's internals. Compose them in the page, or promote the common part.
- Import cycles mean that something sits in the wrong layer.

## Components

- One route or feature uses it → its folder. Several do → shared components. Generic, no domain
  knowledge (button, modal) → the UI kit. Check the kit before writing a new one.
- Split when a part has its own responsibility, state or reason to change, is reused, or when you
  are already hurting: hard to test, hard to read, re-renders too much.
- Length alone is a prompt to look, not a reason to split. Splitting one cohesive piece of JSX
  into five files adds props and hides the flow.

## Business logic

- Rules, thresholds, sorting, filtering, totals, status mapping → pure functions that take values
  and return values. They are testable without rendering.
- A hook connects those functions to state and data. A component calls the hook and renders.
- A function that calls no hooks is not a hook: do not name it `use*`.
- Keep it proportional. One trivial condition can stay in the JSX; a pass-through hook or
  "service" with nothing in it is noise.

## Constants, helpers, utils, types

- Name a value when its meaning is not obvious or it is repeated. Keep it next to its user.
- Avoid app-wide `constants.ts`, `utils.ts`, `helpers.ts`, `types.ts`: they become dumping grounds.
  Shared files get topic names - `github-urls.ts`, `format-cost.ts`.
- **Helper**: knows this project's domain. **Util**: would work unchanged in another project.
- Types follow the same rule. Types of API data come from the shared contract, not a local copy.

## Promote, duplicate or demote

- Promote when a second real user exists **and** both change for the same reason. Move the code with
  its test, then update every import; leave no copy or re-export behind.
- If two pieces only look alike, keep both. A wrong abstraction costs more than duplication.
- If a shared function needs a flag per caller, it was probably two functions.
- If shared code is down to one user, move it back to that user.

## index.ts

- Fine as the entry of one component folder, with explicit named exports.
- Avoid `export *` and indexes that gather a whole directory (`components/index.ts`): they hide
  what is public, invite import cycles and pull unused modules into the dev build.
- Inside a folder, import siblings directly, not through its own `index.ts`.

## Next.js

- `app/` is the routing layer. `page.tsx` reads params, picks the loading / error /
  content state and composes; the UI sits in `_components/` and the rules in helpers.
- Put `"use client"` as low as possible. It marks the entry to the client tree, so everything
  imported below it ships to the browser.
- Pick one home for data access. With a separate backend, Next.js does not repeat its logic in
  Server Actions or Route Handlers.

## Existing code

Old files may break these rules. Do not copy their pattern into new code, and do not refactor them
unless the task asks: mention what you noticed instead. A small diff is easier to review.

## Check before finishing

- [ ] Each new file sits at the lowest level that covers all its users.
- [ ] No shared file imports from a feature or route; no feature reaches into another's internals.
- [ ] No rules, thresholds or direct `fetch` calls in component bodies or `page.tsx`.
- [ ] No new catch-all file, no `export *`, no abstraction with a single user.
- [ ] Extracted rules are pure and have a test next to them.
- [ ] Names and file layout match the neighbours.
