# Onion Architecture - examples

Code follows this repo's conventions. `repo-summary` is an illustrative module, not a real one.
Example 1 is complete; the others show only the part that matters.

## 1. A complete module

**Before** - the route knows Drizzle, the schema and the mapping (the shape of
`modules/workspace/routes.ts` today):

```ts
app.get('/workspace', async (req) => {
  const { workspaceId } = await getContext(container, req);
  const repos = await container.db
    .select()
    .from(t.repos)
    .where(eq(t.repos.workspaceId, workspaceId));
  return { repos: repos.map((r) => ({ id: r.id, cloned: Boolean(r.clonePath) })) };
});
```

**After** - five small files, each knowing only what is inside it.

Domain: a pure rule. The current time comes in as an argument.

```ts
// src/modules/repo-summary/domain.ts
export interface TrackedRepo {
  id: string;
  fullName: string;
  clonePath: string | null;
  lastPolledAt: Date | null;
}

export type SyncState = 'not_cloned' | 'fresh' | 'outdated';

const FRESH_MS = 24 * 60 * 60 * 1000;

export function syncState(repo: TrackedRepo, now: Date): SyncState {
  if (!repo.clonePath) return 'not_cloned';
  if (!repo.lastPolledAt) return 'outdated';
  return now.getTime() - repo.lastPolledAt.getTime() <= FRESH_MS ? 'fresh' : 'outdated';
}
```

Port: defined by the module that needs it, in domain types.

```ts
// src/modules/repo-summary/ports.ts
import type { TrackedRepo } from './domain.js';

export interface TrackedRepoRepository {
  listTracked(workspaceId: string): Promise<TrackedRepo[]>;
}
```

Application: the use case. It names no framework, table or `Container`.

```ts
// src/modules/repo-summary/service.ts
import { syncState, type SyncState } from './domain.js';
import type { TrackedRepoRepository } from './ports.js';

export interface RepoSummaryDeps {
  repos: TrackedRepoRepository;
  now: () => Date;
}

export interface RepoSummary {
  id: string;
  full_name: string;
  sync_state: SyncState;
}

export class RepoSummaryService {
  constructor(private deps: RepoSummaryDeps) {}

  async list(workspaceId: string): Promise<RepoSummary[]> {
    const now = this.deps.now();
    const repos = await this.deps.repos.listTracked(workspaceId);
    return repos.map((r) => ({
      id: r.id,
      full_name: r.fullName,
      sync_state: syncState(r, now),
    }));
  }
}
```

Infrastructure: the only file that knows Drizzle. Selecting explicit columns does the mapping.

```ts
// src/modules/repo-summary/repository.ts
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { TrackedRepo } from './domain.js';
import type { TrackedRepoRepository } from './ports.js';

export class DrizzleTrackedRepoRepository implements TrackedRepoRepository {
  constructor(private db: Db) {}

  async listTracked(workspaceId: string): Promise<TrackedRepo[]> {
    return this.db
      .select({
        id: t.repos.id,
        fullName: t.repos.fullName,
        clonePath: t.repos.clonePath,
        lastPolledAt: t.repos.lastPolledAt,
      })
      .from(t.repos)
      .where(eq(t.repos.workspaceId, workspaceId));
  }
}
```

Presentation: transport only.

```ts
// src/modules/repo-summary/routes.ts
import type { FastifyInstance } from 'fastify';
import { getContext } from '../_shared/context.js';

export default async function repoSummaryRoutes(app: FastifyInstance) {
  const { container } = app;

  app.get('/repo-summary', async (req) => {
    const { workspaceId } = await getContext(container, req);
    return container.repoSummaryService.list(workspaceId);
  });
}
```

Composition root: the only place that names both the port's user and its implementation.
Add to the `Container` class in `src/platform/container.ts`:

```ts
private _repoSummaryService?: RepoSummaryService;

get repoSummaryService(): RepoSummaryService {
  return (this._repoSummaryService ??= new RepoSummaryService({
    repos: new DrizzleTrackedRepoRepository(this.db),
    now: () => new Date(),
  }));
}
```

The service test needs no database and no `vi.mock`:

```ts
// test/repo-summary.test.ts
import { expect, it } from 'vitest';
import type { TrackedRepoRepository } from '../src/modules/repo-summary/ports.js';
import { RepoSummaryService } from '../src/modules/repo-summary/service.js';

it('marks a repo polled more than a day ago as outdated', async () => {
  const repos: TrackedRepoRepository = {
    listTracked: async () => [
      { id: '1', fullName: 'a/b', clonePath: '/c', lastPolledAt: new Date('2026-01-01') },
    ],
  };
  const service = new RepoSummaryService({ repos, now: () => new Date('2026-01-03') });

  expect(await service.list('ws')).toEqual([
    { id: '1', full_name: 'a/b', sync_state: 'outdated' },
  ]);
});
```

## 2. Several writes, one repository

**Before** - `GET /pulls/:id` in `modules/pulls/routes.ts`. If the insert fails, the files are gone:

```ts
await container.db.delete(t.prFiles).where(eq(t.prFiles.prId, pr.id));
await container.db.insert(t.prFiles).values(files);
```

**After** - one method named by intent owns the transaction. `values([])` throws in Drizzle,
so the empty case is handled. `false` tells the service that the PR is gone, and it throws `NotFoundError`:

```ts
// src/modules/repo-summary/repository/pull-files.repo.ts
import { eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';

export interface PullFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

export class DrizzlePullFilesRepository {
  constructor(private db: Db) {}

  async replaceFiles(workspaceId: string, prId: string, files: PullFile[]): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [pr] = await tx
        .select({ workspaceId: t.pullRequests.workspaceId })
        .from(t.pullRequests)
        .where(eq(t.pullRequests.id, prId));
      if (pr?.workspaceId !== workspaceId) return false;

      await tx.delete(t.prFiles).where(eq(t.prFiles.prId, prId));
      if (files.length > 0) await tx.insert(t.prFiles).values(files.map((f) => ({ ...f, prId })));
      return true;
    });
  }
}
```

## 3. Several repositories, one transaction

The service decides *what* is atomic; infrastructure decides *how*. Nothing like this exists in
the repo yet - add it when the first use case needs it.

```ts
// src/platform/unit-of-work.ts
/** Port: runs `work` atomically, with repositories bound to one transaction. */
export interface UnitOfWork<Repos> {
  run<T>(work: (repos: Repos) => Promise<T>): Promise<T>;
}
```

```ts
// src/db/unit-of-work.ts
import type { Db } from './client.js';
import type { UnitOfWork } from '../platform/unit-of-work.js';

export class DrizzleUnitOfWork<Repos> implements UnitOfWork<Repos> {
  constructor(
    private db: Db,
    private bind: (db: Db) => Repos,
  ) {}

  run<T>(work: (repos: Repos) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(this.bind(tx)));
  }
}
```

In a service. The slow external call stays outside the transaction:

```ts
const detail = await this.deps.github.getPullRequest(ref, number);
await this.deps.uow.run(async ({ pulls, commits }) => {
  await pulls.saveDetail(workspaceId, prId, detail);
  await commits.replaceAll(workspaceId, prId, detail.commits);
});
```

In `container.ts`:

```ts
new DrizzleUnitOfWork(this.db, (db) => ({
  pulls: new DrizzlePullRepository(db),
  commits: new DrizzleCommitRepository(db),
}));
```

A test fake is one line: `{ run: (work) => work(fakeRepos) }`.

## 4. A port for an external tool

**Bad** - the SDK's vocabulary leaks into the port, so every caller depends on the SDK:

```ts
import type OpenAI from 'openai';

export interface Summarizer {
  summarize(req: OpenAI.ChatCompletionCreateParams): Promise<OpenAI.ChatCompletion>;
}
```

**Good** - the port says what the use case needs; the adapter translates:

```ts
export interface Summarizer {
  summarize(text: string): Promise<{ summary: string; costUsd: number | null }>;
}
```

Before adding a port, check whether `LLMProvider` or another port in `@devdigest/shared`
`adapters.ts` already covers the need.

## 5. A job handler is an entry point

**Bad** - the use case lives in the callback, so it can only run as a job:

```ts
container.jobs.register(SYNC_JOB_KIND, async (payload) => {
  const { repoId } = payload as SyncPayload;
  const rows = await container.db.select().from(t.repos).where(eq(t.repos.id, repoId));
  // ...forty more lines
});
```

**Good** - parse, then delegate. A job payload was stored in the database, so it is parsed
like any other input:

```ts
container.jobs.register(SYNC_JOB_KIND, async (payload) => {
  const { workspaceId, repoId } = SyncPayload.parse(payload);
  await container.syncService.syncRepo(workspaceId, repoId);
});
```

## 6. A business rule hiding in a route

**Bad:**

```ts
if (pr.status === 'open' && pr.lastReviewedSha !== pr.headSha) status = 'needs_review';
```

**Good** - already in the repo: `deriveReviewStatus` in `modules/pulls/status.ts` is pure,
takes `now` as an argument, and is tested without mocks in `test/pulls-status.test.ts`.
