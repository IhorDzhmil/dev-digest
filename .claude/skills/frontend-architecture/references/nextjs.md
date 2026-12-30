# Next.js App Router: architecture

Where things go, not how the APIs work. For file conventions, props that can cross the boundary,
async `params`, metadata and caching see [next-best-practices](../../next-best-practices/SKILL.md).

Contents: [Routes](#routes) · [The client boundary](#the-client-boundary) · [Providers](#providers) ·
[Data](#data-who-owns-it) · [Environment](#environment)

## Routes

```
src/
  app/
    (workspace)/                 route group: shares a layout, not in the URL
      layout.tsx                 chrome common to these routes, nothing page-specific
      projects/
        page.tsx                 reads params, composes
        _components/ProjectList/ UI of this route only
        _lib/                    other private code of this route, if needed
  components/                    used by several routes
  lib/                           API client, shared logic
```

- A file in `app/` is not a route until it is `page` or `route`, so colocating is safe. The `_`
  prefix makes the intent explicit and avoids clashes with special file names.
- `page.tsx` stays thin: params, data hooks or loading, top-level states, composition. If it
  filters, formats or holds rules, move those out. A thin page is easy to change when routing changes.
- `layout.tsx` holds what every child route needs. Layouts do not re-render on navigation between
  their children, so page-specific state or data does not belong there.
- Add a route group when routes need a different layout or a clear section, not for decoration.
- Put state that should survive reload or be shareable (tab, filter, page) in the URL.

## The client boundary

`"use client"` marks where the server tree hands over to the client tree. Every module imported
from that file becomes client code as well.

- Needed at the entry of the client tree. A component imported only by client components works
  without its own directive; follow the project's habit on whether to repeat it.
- Push it down: mark the interactive part, not the page or layout.

```tsx
// Bad: page.tsx starts with "use client" because of one button - the whole route ships as JS

// Good: page.tsx stays on the server
export default async function Page() {
  const article = await getArticle();
  return (
    <article>
      <h1>{article.title}</h1>
      <LikeButton id={article.id} />  {/* LikeButton.tsx has "use client" */}
    </article>
  );
}
```

- To show server content inside an interactive wrapper, pass it as `children`. Importing it from
  the client file would turn it into client code.
- Pass only the fields the client component uses: props are visible in the browser.
- Pure rules import neither `next/*` nor browser APIs, so both sides can use them.
- A dashboard behind its own API can reasonably be mostly client-side. Moving the boundary down
  pays off when there is static or server-fetched content to keep out of the bundle.

## Providers

Context needs the client, the layout should stay on the server. Put the provider stack in one
client file that takes `children`, and render it as deep as its users allow:

```tsx
// providers.tsx
"use client";
export function Providers({ children }: { children: React.ReactNode }) { … }

// layout.tsx (server)
<body><Providers>{children}</Providers></body>
```

A provider used by one section belongs in that section's layout, not the root.

## Data: who owns it?

This decides the architecture. For choosing between a Server Component, Server Action and Route
Handler call by call, see [data-patterns](../../next-best-practices/data-patterns.md).

**Next.js is the backend** (talks to the database or holds secrets):
- Reads and mutations go through one data access layer, a `server-only` module. It checks
  authorization and returns only the fields the UI needs, never raw records.
- Server Actions stay thin: validate the input, check the user, call that layer. A check on the
  page does not protect the action.

**A separate backend exists** (REST, GraphQL, another service):
- One API client module, one query layer on top. Components never call `fetch`.
- Do not wrap every endpoint in a Route Handler or Server Action. The extra hop duplicates
  contracts and error handling and adds nothing. A proxy that adds credentials the browser must
  not see is a good exception.
- With TanStack Query, Server Components may prefetch and hydrate; one side should own rendering
  of the data, or the two copies drift apart after a refetch.

## Environment

- `NEXT_PUBLIC_*` values are inlined into the browser bundle: treat them as public.
- Read other variables only in server modules, in one place.
