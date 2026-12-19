import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { withFailingWrite } from './helpers/failing-write.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { DrizzleAgentsRepository } from '../src/modules/agents/repository.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,2 +10,3 @@
   port: 3000,
+  key: "x",
   redisUrl: x,`;

const REVIEW = {
  verdict: 'request_changes',
  summary: 's',
  score: 42,
  findings: [
    {
      id: 'f',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'r',
      confidence: 0.9,
      kind: 'finding',
    },
  ],
};

/** A write that fails halfway must leave the database as it was. */
d('atomic writes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const agentValues = () => ({
    workspaceId,
    name: `Atomic ${seq++}`,
    provider: 'openai' as const,
    model: 'm',
    systemPrompt: 'p',
  });

  async function makePr() {
    const { db } = pg.handle;
    const name = `atomic-${seq++}`;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 'T',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'sha1',
      })
      .returning();
    return pr!;
  }

  const makeApp = () =>
    buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
      },
    });

  describe('agents', () => {
    it('setSkills keeps the old links when the new set cannot be saved', async () => {
      const { db } = pg.handle;
      const repo = new DrizzleAgentsRepository(db);
      const agent = await repo.insert(agentValues());
      const [skill] = await db
        .insert(t.skills)
        .values({ workspaceId, name: 'S', description: 'd', type: 'custom', source: 'manual', body: 'b' })
        .returning();
      await repo.setSkills(agent.id, [skill!.id]);

      // A duplicate id violates the primary key after the old links were deleted.
      await expect(repo.setSkills(agent.id, [skill!.id, skill!.id])).rejects.toThrow();

      expect((await repo.skillLinks(agent.id)).map((l) => l.skill_id)).toEqual([skill!.id]);
    });

    it('insert does not leave an agent without its version snapshot', async () => {
      const { db } = pg.handle;
      const values = agentValues();
      await withFailingWrite(db, 'agent_versions', async () => {
        await expect(new DrizzleAgentsRepository(db).insert(values)).rejects.toThrow();
      });
      expect(await db.select().from(t.agents).where(eq(t.agents.name, values.name))).toEqual([]);
    });

    it('update does not bump the version when the snapshot fails', async () => {
      const { db } = pg.handle;
      const repo = new DrizzleAgentsRepository(db);
      const agent = await repo.insert(agentValues());
      await withFailingWrite(db, 'agent_versions', async () => {
        await expect(repo.update(workspaceId, agent.id, { model: 'new' })).rejects.toThrow();
      });
      expect(await repo.getById(workspaceId, agent.id)).toMatchObject({ version: 1, model: 'm' });
    });

    it('concurrent updates get different versions, each with a snapshot', async () => {
      const repo = new DrizzleAgentsRepository(pg.handle.db);
      const agent = await repo.insert(agentValues());
      await Promise.all(
        ['m1', 'm2', 'm3'].map((model) => repo.update(workspaceId, agent.id, { model })),
      );
      const versions = await repo.listVersions(agent.id);
      expect(versions.map((v) => v.version)).toEqual([4, 3, 2, 1]);
    });
  });

  describe('reviews', () => {
    it('a failed findings insert leaves no review and does not mark the PR reviewed', async () => {
      const { db } = pg.handle;
      const agent = await new DrizzleAgentsRepository(db).insert(agentValues());
      const pr = await makePr();
      const app = await makeApp();
      await withFailingWrite(db, 'findings', async () => {
        await app.inject({
          method: 'POST',
          url: `/pulls/${pr.id}/review`,
          payload: { agentId: agent.id },
        });
        await waitForPrRuns(db, pr.id);
      });

      const [run] = await db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
      expect(run!.status).toBe('failed');
      expect(await db.select().from(t.reviews).where(eq(t.reviews.prId, pr.id))).toEqual([]);
      const [after] = await db.select().from(t.pullRequests).where(eq(t.pullRequests.id, pr.id));
      expect(after!.lastReviewedSha).toBeNull();
      await app.close();
    });

    it('a run that cannot be created leaves no empty batch behind', async () => {
      const { db } = pg.handle;
      const agent = await new DrizzleAgentsRepository(db).insert(agentValues());
      const pr = await makePr();
      const app = await makeApp();
      const res = await withFailingWrite(db, 'agent_runs', () =>
        app.inject({
          method: 'POST',
          url: `/pulls/${pr.id}/review`,
          payload: { agentId: agent.id },
        }),
      );
      expect(res.statusCode).toBe(500);
      expect(
        await db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.prId, pr.id)),
      ).toEqual([]);
      await app.close();
    });

    it('deleting a run keeps its review when the batch cannot be removed', async () => {
      const { db } = pg.handle;
      const agent = await new DrizzleAgentsRepository(db).insert(agentValues());
      const pr = await makePr();
      const app = await makeApp();
      await app.inject({
        method: 'POST',
        url: `/pulls/${pr.id}/review`,
        payload: { agentId: agent.id },
      });
      const [run] = await waitForPrRuns(db, pr.id);
      expect(run!.status).toBe('done');

      const del = () => app.inject({ method: 'DELETE', url: `/runs/${run!.id}` });
      const failed = await withFailingWrite(db, 'multi_agent_runs', del, { op: 'DELETE' });
      expect(failed.statusCode).toBe(500);
      const reviews = () => db.select().from(t.reviews).where(eq(t.reviews.prId, pr.id));
      expect(await reviews()).toHaveLength(1);

      expect((await del()).json()).toEqual({ ok: true });
      expect(await reviews()).toEqual([]);
      await app.close();
    });
  });

  describe('pulls', () => {
    const files = (prId: string) =>
      pg.handle.db.select().from(t.prFiles).where(eq(t.prFiles.prId, prId));

    const appWithGithub = (github = new MockGitHubClient()) =>
      buildApp({
        config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
        db: pg.handle.db,
        overrides: { github },
      });

    it('a failed refresh keeps the stored files and is reported, not served as offline', async () => {
      const { db } = pg.handle;
      const pr = await makePr();
      const app = await appWithGithub();
      const get = () => app.inject({ method: 'GET', url: `/pulls/${pr.id}` });
      expect((await get()).statusCode).toBe(200);
      const before = await files(pr.id);
      expect(before).toHaveLength(1);

      const res = await withFailingWrite(db, 'pr_commits', get);
      expect(res.statusCode).toBe(500);
      expect(await files(pr.id)).toEqual(before);
      await app.close();
    });

    it('concurrent refreshes do not duplicate files', async () => {
      const pr = await makePr();
      const app = await appWithGithub();
      await Promise.all(
        Array.from({ length: 5 }, () => app.inject({ method: 'GET', url: `/pulls/${pr.id}` })),
      );
      expect(await files(pr.id)).toHaveLength(1);
      await app.close();
    });

    it('poll stores when a new PR was opened', async () => {
      const { db } = pg.handle;
      const { repoId } = await makePr();
      const app = await appWithGithub();
      await app.inject({ method: 'POST', url: `/repos/${repoId}/poll` });
      const rows = await db.select().from(t.pullRequests).where(eq(t.pullRequests.repoId, repoId));
      expect(rows.find((r) => r.number === 482)!.openedAt).toEqual(new Date('2026-06-01T00:00:00Z'));
      await app.close();
    });
  });

  it('PUT /settings saves all keys or none', async () => {
    const { db } = pg.handle;
    const app = await makeApp();
    const settings = async () => (await app.inject({ method: 'GET', url: '/settings' })).json();
    const before = await settings();
    const res = await withFailingWrite(
      db,
      'settings',
      () => app.inject({ method: 'PUT', url: '/settings', payload: { aaa: 1, zzz: 2 } }),
      { when: "NEW.key = 'zzz'" },
    );
    expect(res.statusCode).toBe(500);
    expect(await settings()).toEqual(before);
    await app.close();
  });
});
