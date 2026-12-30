# Frontend Architecture skill

Answers "where does this code go?" for React and Next.js: components, constants, helpers, utils,
hooks, business logic, types, routes, and which part may import which.

| | |
|---|---|
| **Version** | 1.1.1 |
| **Created / updated** | 2026-12-18 / 2026-12-18 |
| **Scope** | General rules for any React / Next.js app, plus a profile for DevDigest `client/` |
| **License** | MIT |
| **Stack it was written for** | React 19 · Next.js 15.5 (App Router) · TanStack Query 5 · TypeScript |
| **Related skills** | [react-best-practices](../react-best-practices/SKILL.md) · [next-best-practices](../next-best-practices/SKILL.md) · [react-testing-library](../react-testing-library/SKILL.md) · [onion-architecture](../onion-architecture/SKILL.md) (backend) |

## Files

| File | Purpose |
|------|---------|
| [SKILL.md](SKILL.md) | The rules and checklist - what the agent loads first |
| [references/placement.md](references/placement.md) | Constants, helpers, utils, hooks, types, promotion, `index.ts` |
| [references/business-logic.md](references/business-logic.md) | Separating rules from React, with a worked refactoring |
| [references/nextjs.md](references/nextjs.md) | Routes, client boundary, providers, data ownership |
| [references/devdigest.md](references/devdigest.md) | Project profile: links to the `client/` docs, additions, precedence, real examples |
| `evals/` | Test cases in the `skill-creator` format |
| README.md | Metadata, decisions, sources |

To reuse the skill in another project, replace `references/devdigest.md`.

## What it leaves to other skills

| Topic | Skill |
|-------|-------|
| State, effects, memoization, keys, accessibility | `react-best-practices` |
| Next.js file conventions, serializable props, caching, metadata | `next-best-practices` |
| Writing tests | `react-testing-library` |
| Backend layers | `onion-architecture` |

## Design decisions

The sources disagree in places. This is what was chosen and why.

| Question | Decision | Sources |
|----------|----------|---------|
| Organize by feature or by type? | By feature or route. Josh Comeau prefers organizing by function, since feature borders are unclear; most other sources, and App Router colocation, favour features | 1, 2, 3, 4, 6 |
| When to move code to shared? | On the second real user with the same reason to change | 4, 5, 13 |
| When to split a component? | By responsibility or a real problem. `react-best-practices` sets a 200-line limit; here length is a prompt to look | 11, 12 |
| Where is business logic? | Pure functions, connected by hooks, only where there is logic to isolate | 7, 8, 9, 10 |
| `helpers` or `utils`? | Helpers know the domain, utils do not. Folder names follow the project | 3, 4 |
| `index.ts`? | One component folder, explicit exports. TkDodo and Bulletproof React advise against barrels; FSD requires a public API | 1, 14, 15, 19 |
| Folder names `components`, `hooks`, `types`? | Allowed. FSD calls them bad segment names, but they are the norm in React and in this repo | 14 |
| Where do queries live? | General: one data layer, key and fetcher together. TkDodo colocates queries per feature and now prefers `queryOptions` to custom hooks. DevDigest keeps hooks in `lib/hooks/*` | 16, 17 |
| Server Actions and Server Component fetching? | Yes, when Next.js owns the data. With a separate backend, one API client and query layer | 22, 23, 25, 28 |
| May `page.tsx` call hooks? | Yes in DevDigest, as `client/docs/component-conventions.md` says. Next.js advises a low client boundary; that matters less for a client-side studio behind its own API | 21, 24 |
| What if another skill disagrees? | `references/devdigest.md` has a table of what wins in `client/` | - |

## Sources

### Project structure and colocation

1. [Bulletproof React: Project Structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) - one-way imports, no imports between features, direct imports
2. [Next.js: Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) - colocation in `app/`, private folders
3. Josh W. Comeau, [Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/) - helpers versus utils; files of one component stay together
4. Robin Wieruch, [React Folder Structure Best Practices](https://www.robinwieruch.de/react-folder-structure/) - move up when two or more features need it
5. Kent C. Dodds, [Colocation](https://kentcdodds.com/blog/colocation) - keep code close to its use; the cost of "reusable" utilities
6. React (legacy docs), [File Structure](https://legacy.reactjs.org/docs/faq-structure.html) - no official structure, limit nesting

### Business logic

7. Juntao Qiu, [Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html) - separate view from non-view logic
8. Johannes Kettmann, [Clean(er) React Architecture, part 6: Business Logic Separation](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-6-business-logic-separation-221g) - logic without React, only where there is logic
9. Johannes Kettmann, [Clean(er) React Architecture, part 7: Domain Logic](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-7-domain-logic-lg) - domain functions instead of utility dumping grounds
10. React, [Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) - what is and is not a hook

### Splitting and abstraction

11. React, [Thinking in React](https://react.dev/learn/thinking-in-react) - one concern per component
12. Kent C. Dodds, [When to break up a component into multiple components](https://kentcdodds.com/blog/when-to-break-up-a-component-into-multiple-components) - split on real problems
13. Kent C. Dodds, [AHA Programming](https://kentcdodds.com/blog/aha-programming) - duplication over the wrong abstraction

### Module boundaries, queries, types

14. Feature-Sliced Design: [Layers](https://feature-sliced.design/docs/reference/layers), [Slices and segments](https://feature-sliced.design/docs/reference/slices-segments), [Public API](https://feature-sliced.design/docs/reference/public-api) - import only from lower layers
15. TkDodo, [Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) - import cycles, slow dev builds
16. TkDodo, [Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys) - keys next to their queries
17. TkDodo, [Creating Query Abstractions](https://tkdodo.eu/blog/creating-query-abstractions) - `queryOptions` as the base abstraction
18. Matt Pocock, [Where To Put Your Types in Application Code](https://www.totaltypescript.com/where-to-put-your-types-in-application-code) - share a type as narrowly as possible
19. Shu Ding, [How we optimized package imports in Next.js](https://vercel.com/blog/how-we-optimized-package-imports-in-next-js) - the cost of barrels
20. eslint-plugin-import, [no-restricted-paths](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-restricted-paths.md) - checking import direction

### Next.js architecture

21. [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) - boundary placement, providers
22. [Data security](https://nextjs.org/docs/app/guides/data-security) - data access layer, thin Server Actions
23. [Backend for Frontend](https://nextjs.org/docs/app/guides/backend-for-frontend) - when a Route Handler is justified
24. [use client](https://nextjs.org/docs/app/api-reference/directives/use-client) - the directive is needed only at the boundary
25. [Fetching Data](https://nextjs.org/docs/app/getting-started/fetching-data) - reads in Server Components
26. [Route Groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups)
27. [Layouts and Pages](https://nextjs.org/docs/app/getting-started/layouts-and-pages)
28. TanStack Query, [Advanced Server Rendering](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr) - Server Components as a place to prefetch

All sources were read on 2026-12-18. The Next.js docs describe the latest version, newer than the
15.5 used here, so version-specific APIs were left out.

## Maintenance

- Bump `metadata.version` and `updated` in `SKILL.md`, the table above and the changelog together:
  major - a rule is reversed or removed; minor - a rule is added; patch - wording or links.
- When `client/docs/component-conventions.md` changes, check `references/devdigest.md`.

## Changelog

- **1.1.1** (2026-12-18) - removed what repeated the `client/` docs and `next-best-practices`; links instead.
- **1.1.0** (2026-12-18) - table of precedence over other skills; pages may call hooks, in line with the project docs.
- **1.0.0** (2026-12-18) - first version: placement, layers, business logic, Next.js, DevDigest profile.
