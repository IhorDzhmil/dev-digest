# Adding a feature module

Modules are Fastify plugins registered statically (no filesystem autoload, so the
same path works under tsx, the bundler, and vitest).

## Steps
1. Create `src/modules/<name>/routes.ts` exporting a default async plugin:
   ```ts
   export default async function fooRoutes(appBase: FastifyInstance) {
     const app = appBase.withTypeProvider<ZodTypeProvider>();
     const { container } = app;
     app.get('/foo/:id', { schema: { params: IdParams } }, async (req) => {
       const { workspaceId } = await getContext(container, req);
       // ...
     });
   }
   ```
   Reuse `IdParams` (`../_shared/schemas.js`) and `getContext` (`../_shared/context.js`).
2. Put orchestration in `service.ts` and Drizzle queries in `repository.ts`, which implements
   an interface from `ports.ts`. Scope every query by `workspaceId`. The service takes an explicit
   `deps` object of ports, never the `Container`; build it in a `<name>Service` getter in
   `src/platform/container.ts` and call `container.<name>Service` from the route.
   Small example: `src/modules/workspace/`.
3. Register it: one import + one entry in `src/modules/index.ts`.
4. New tables: add them in `src/db/schema/<area>.ts`, re-export from `src/db/schema.ts`,
   then `pnpm db:generate && pnpm db:migrate`.
5. Request/response shapes that the client uses → Zod contract in
   `src/vendor/shared/contracts/` **and** the mirror in `client/src/vendor/shared/`.
6. Background work → register a job handler on `container.jobs` (see
   `RepoService.registerCloneJobHandler`) and `enqueue` it; don't block the request.
7. Cross-module data → inject it in `container.ts` (as `agentsRepo` / `repoIntel` in `reviewService`),
   never import another module's internals.

## Tests
- Hermetic route/service tests with `ContainerOverrides` + `src/adapters/mocks.ts`.
- DB-backed tests import `test/helpers/pg.ts` and **must** be named `*.it.test.ts`.
- New package-path dependencies may require updating the CI `paths:` filters.
