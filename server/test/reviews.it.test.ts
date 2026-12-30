import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import type { Review } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/**
 * A unified diff touching src/config.ts (line 11 added) so grounding can keep a
 * finding on line 11 and drop one on line 999 / a non-existent file.
 */
const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

/** A Review fixture: one valid finding (line 11), one hallucinated (line 999). */
const REVIEW_FIXTURE: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded Stripe secret introduced.',
  score: 42,
  findings: [
    {
      id: 'f-valid',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live Stripe key is committed in source.',
      suggestion: 'Move the key to an environment variable.',
      confidence: 0.95,
      kind: 'finding',
    },
    {
      id: 'f-halluc',
      severity: 'WARNING',
      category: 'bug',
      title: 'Phantom finding on a line not in the diff',
      file: 'src/config.ts',
      start_line: 999,
      end_line: 999,
      rationale: 'This line does not exist in the diff.',
      confidence: 0.5,
      kind: 'finding',
    },
  ],
};

let repoSeq = 0;
async function setupRepoAndPr(db: PgFixture['handle']['db'], workspaceId: string) {
  const name = `payments-api-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 482,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      branch: 'feat/rl',
      base: 'main',
      headSha: 'a1b2c3d4',
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
      body: 'Add rate limiting. Closes #471.',
    })
    .returning();
  // persist the patch so the reviewer can reconstruct a diff (MockGit also returns one)
  await db.insert(t.prFiles).values({
    prId: pr!.id,
    path: 'src/config.ts',
    additions: 1,
    deletions: 0,
    patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
  });
  return { repo: repo!, pr: pr! };
}

d('A2 reviews + agents (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function appWith(structured: unknown, provider: 'openai' | 'anthropic' = 'openai') {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: {
          [provider]: new MockLLMProvider(provider, { structured }),
        },
      },
    });
  }

  it('agents CRUD', async () => {
    const app = await appWith(REVIEW_FIXTURE);

    const created = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: {
        name: 'Test Reviewer',
        provider: 'openai',
        model: 'gpt-4.1',
        system_prompt: 'You are a reviewer.',
      },
    });
    expect(created.statusCode).toBe(201);
    const agent = created.json();
    expect(agent.version).toBe(1);

    const list = (await app.inject({ method: 'GET', url: '/agents' })).json();
    expect(list.some((a: { id: string }) => a.id === agent.id)).toBe(true);

    // a config change bumps version
    const updated = (
      await app.inject({
        method: 'PUT',
        url: `/agents/${agent.id}`,
        payload: { system_prompt: 'Updated prompt.' },
      })
    ).json();
    expect(updated.version).toBe(2);

    await app.close();
  });

  it('runs a review: map-reduce + grounding drops the hallucinated finding, keeps the valid one', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Sec', provider: 'openai', model: 'gpt-4.1', system_prompt: 'sec' },
      })
    ).json();

    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/review`,
      payload: { agentId: agent.id },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.runs).toHaveLength(1);

    // runReview is fire-and-forget: wait for the background run, then read the
    // persisted reviews (the POST returns runIds, not the reviews themselves).
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const reviews = (
      await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })
    ).json();
    expect(reviews).toHaveLength(1);

    const review = reviews[0];
    expect(review.verdict).toBe('request_changes');
    // Score is derived from the GROUNDED findings, not the model's self-reported
    // 42: grounding keeps one CRITICAL (line 11) ⇒ 100 − 35 = 65.
    expect(review.score).toBe(65);
    // grounding kept only the valid finding (line 11), dropped the line-999 one
    expect(review.findings).toHaveLength(1);
    expect(review.findings[0].file).toBe('src/config.ts');
    expect(review.findings[0].start_line).toBe(11);

    // a run_traces document was written (single doc)
    const runId = body.runs[0].run_id;
    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(trace.config.model).toBe('gpt-4.1');
    expect(trace.stats.grounding).toBe('1/2 passed');
    expect(trace.log.length).toBeGreaterThan(0);

    // agent_runs row populated for A5 to aggregate
    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    expect(run!.status).toBe('done');
    expect(run!.findingsCount).toBe(1);
    expect(run!.grounding).toBe('1/2 passed');

    await app.close();
  });

  it('dual-provider structured output: anthropic provider returns the same Review shape', async () => {
    const app = await appWith(REVIEW_FIXTURE, 'anthropic');
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Claude Rev', provider: 'anthropic', model: 'claude-x', system_prompt: 'rev' },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const reviews = (
      await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })
    ).json();
    expect(reviews[0].findings).toHaveLength(1);
    expect(reviews[0].model).toBe('claude-x');
    await app.close();
  });

  it('finding actions: accept, dismiss', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'ActAgent', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const reviews = (
      await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })
    ).json();
    const findingId = reviews[0].findings[0].id;

    const accepted = (
      await app.inject({ method: 'POST', url: `/findings/${findingId}/accept` })
    ).json();
    expect(accepted.finding.accepted_at).not.toBeNull();

    const dismissed = (
      await app.inject({ method: 'POST', url: `/findings/${findingId}/dismiss` })
    ).json();
    expect(dismissed.finding.dismissed_at).not.toBeNull();
    expect(dismissed.finding.accepted_at).toBeNull();

    await app.close();
  });

  it('run routes answer 404 for a run of another workspace and leave it untouched', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const db = pg.handle.db;
    const [other] = await db.insert(t.workspaces).values({ name: 'other-ws' }).returning();
    const { pr } = await setupRepoAndPr(db, other!.id);
    const [run] = await db
      .insert(t.agentRuns)
      .values({ workspaceId: other!.id, prId: pr.id, status: 'running', source: 'local' })
      .returning();
    const trace = { log: ['secret'] } as unknown as typeof t.runTraces.$inferInsert.trace;
    await db.insert(t.runTraces).values({ runId: run!.id, trace });

    const cancel = await app.inject({ method: 'POST', url: `/runs/${run!.id}/cancel` });
    const traceRes = await app.inject({ method: 'GET', url: `/runs/${run!.id}/trace` });
    const events = await app.inject({ method: 'GET', url: `/runs/${run!.id}/events` });
    expect([cancel.statusCode, traceRes.statusCode, events.statusCode]).toEqual([404, 404, 404]);

    const [after] = await db.select().from(t.agentRuns).where(eq(t.agentRuns.id, run!.id));
    expect(after!.status).toBe('running');
    await app.close();
  });

  it('cancelling a finished run is a no-op, an unknown run is 404', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const db = pg.handle.db;
    const { pr } = await setupRepoAndPr(db, workspaceId);
    const [run] = await db
      .insert(t.agentRuns)
      .values({ workspaceId, prId: pr.id, status: 'done', source: 'local' })
      .returning();

    const finished = await app.inject({ method: 'POST', url: `/runs/${run!.id}/cancel` });
    expect(finished.statusCode).toBe(200);
    const [after] = await db.select().from(t.agentRuns).where(eq(t.agentRuns.id, run!.id));
    expect(after!.status).toBe('done');

    const unknown = '00000000-0000-4000-8000-000000000000';
    const missing = await app.inject({ method: 'POST', url: `/runs/${unknown}/cancel` });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });

  it('SSE: /runs/:id/events streams events and completes', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'SseAgent', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    // The run is synchronous; events are buffered on the bus. Subscribing after
    // the run still replays the buffer (replay-first semantics), then completes.
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } })
    ).json();
    const runId = body.runs[0].run_id;

    const sse = await app.inject({ method: 'GET', url: `/runs/${runId}/events` });
    expect(sse.statusCode).toBe(200);
    expect(sse.headers['content-type']).toContain('text/event-stream');
    // The replay buffer should contain our log lines as SSE `data:` frames.
    expect(sse.payload).toContain('Starting review');
    expect(sse.payload).toContain('Citation grounding');
    await app.close();
  });

  it('run all enabled agents reviews with each enabled agent', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { all: true } })
    ).json();
    // seed has 2 enabled agents; we may have created more above in this PR's ws.
    expect(body.runs.length).toBeGreaterThanOrEqual(2);
    await app.close();
  });
});

/** Mock LLM whose completions always fail — used for the failed-run cost case. */
class FailingLLM extends MockLLMProvider {
  async complete(): Promise<never> {
    throw new Error('mock provider exploded');
  }
  async completeStructured(): Promise<never> {
    throw new Error('mock provider exploded');
  }
}

d('Run cost (AC-S2..S6, Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function appWith(llm: MockLLMProvider, github = false) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        ...(github ? { github: new MockGitHubClient() } : {}),
        llm: { openai: llm },
      },
    });
  }

  async function createAgent(app: Awaited<ReturnType<typeof appWith>>, name: string) {
    return (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'sec' },
      })
    ).json();
  }

  /** Insert a run row directly, so ran_at / cost_usd can be controlled. */
  async function insertRun(
    prId: string,
    o: { status: string; ranAt: string; costUsd: number | null; multiRunId?: string | null },
  ): Promise<string> {
    const [row] = await pg.handle.db
      .insert(t.agentRuns)
      .values({
        workspaceId,
        prId,
        provider: 'openai',
        model: 'gpt-4.1',
        status: o.status,
        ranAt: new Date(o.ranAt),
        costUsd: o.costUsd,
        multiRunId: o.multiRunId ?? null,
      })
      .returning();
    return row!.id;
  }

  /** Insert a multi_agent_runs row (= one review) with a controlled ran_at. */
  async function insertMultiRun(prId: string, ranAt: string): Promise<string> {
    const [row] = await pg.handle.db
      .insert(t.multiAgentRuns)
      .values({ workspaceId, prId, ranAt: new Date(ranAt) })
      .returning();
    return row!.id;
  }

  async function listedCost(app: Awaited<ReturnType<typeof appWith>>, repoId: string, number: number) {
    const pulls = (await app.inject({ method: 'GET', url: `/repos/${repoId}/pulls` })).json();
    return pulls.find((p: { number: number }) => p.number === number).cost_usd as number | null;
  }

  it('AC-S2: successful run stores cost_usd = sum of mock LLM calls, with no extra calls', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW_FIXTURE });
    const app = await appWith(llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'CostOk');

    const completionsBefore = llm.calls.filter(
      (c) => c.method === 'complete' || c.method === 'completeStructured',
    ).length;
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } })
    ).json();
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    const completions = llm.calls.filter(
      (c) => c.method === 'complete' || c.method === 'completeStructured',
    ).length - completionsBefore;
    // one completion per mock call; each costs 0.001 (MockLLMProvider)
    expect(completions).toBeGreaterThan(0);
    expect(run!.costUsd).toBeGreaterThan(0);
    expect(run!.costUsd).toBeCloseTo(0.001 * completions, 10);
    expect(body.runs[0].run_id).toBe(run!.id);
    await app.close();
  });

  it('AC-S3: failed run stores null cost', async () => {
    const app = await appWith(new FailingLLM('openai'));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'CostFail');

    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(run!.status).toBe('failed');
    expect(run!.costUsd).toBeNull();
    await app.close();
  });

  it('AC-S4: GET /pulls/:id/runs returns cost_usd for each run', async () => {
    const app = await appWith(new MockLLMProvider('openai', { structured: REVIEW_FIXTURE }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'CostList');
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    const runs = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe('done');
    expect(typeof runs[0].cost_usd).toBe('number');
    expect(runs[0].cost_usd).toBeGreaterThan(0);
    await app.close();
  });

  it('AC-S5: GET /runs/:id/trace returns stats.cost_usd for a new run', async () => {
    const app = await appWith(new MockLLMProvider('openai', { structured: REVIEW_FIXTURE }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'CostTrace');
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } })
    ).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    const trace = (await app.inject({ method: 'GET', url: `/runs/${body.runs[0].run_id}/trace` })).json();
    expect(typeof trace.stats.cost_usd).toBe('number');
    expect(trace.stats.cost_usd).toBeGreaterThan(0);
    await app.close();
  });

  it('AC-S6: review with two done runs → sum of their costs', async () => {
    const app = await appWith(new MockLLMProvider('openai'), true);
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const m = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', costUsd: 0.002, multiRunId: m });
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:02Z', costUsd: 0.005, multiRunId: m });
    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(0.007, 10);
    await app.close();
  });

  it('AC-S6: two batches → sum of both (older 0.010 + newer 0.002 + 0.003)', async () => {
    const app = await appWith(new MockLLMProvider('openai'), true);
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const old = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    const fresh = await insertMultiRun(pr.id, '2026-02-01T00:00:00Z');
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', costUsd: 0.01, multiRunId: old });
    await insertRun(pr.id, { status: 'done', ranAt: '2026-02-01T00:00:01Z', costUsd: 0.002, multiRunId: fresh });
    await insertRun(pr.id, { status: 'done', ranAt: '2026-02-01T00:00:02Z', costUsd: 0.003, multiRunId: fresh });
    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(0.015, 10);
    await app.close();
  });

  it('AC-S6: failed / running runs of the review do not change the sum', async () => {
    const app = await appWith(new MockLLMProvider('openai'), true);
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const m = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', costUsd: 0.002, multiRunId: m });
    await insertRun(pr.id, { status: 'failed', ranAt: '2026-01-01T00:00:02Z', costUsd: 0.5, multiRunId: m });
    await insertRun(pr.id, { status: 'running', ranAt: '2026-01-01T00:00:03Z', costUsd: 0.5, multiRunId: m });
    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(0.002, 10);
    await app.close();
  });

  it('AC-S6: newer batch without done runs → earlier runs sum (not null)', async () => {
    const app = await appWith(new MockLLMProvider('openai'), true);
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const old = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    const fresh = await insertMultiRun(pr.id, '2026-02-01T00:00:00Z');
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', costUsd: 0.01, multiRunId: old });
    await insertRun(pr.id, { status: 'running', ranAt: '2026-02-01T00:00:01Z', costUsd: null, multiRunId: fresh });
    await insertRun(pr.id, { status: 'running', ranAt: '2026-02-01T00:00:02Z', costUsd: null, multiRunId: fresh });
    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(0.01, 10);
    await app.close();
  });

  it('AC-S6: done run with NULL cost is ignored in the sum; all NULL → null', async () => {
    const app = await appWith(new MockLLMProvider('openai'), true);
    const a = await setupRepoAndPr(pg.handle.db, workspaceId);
    const ma = await insertMultiRun(a.pr.id, '2026-01-01T00:00:00Z');
    await insertRun(a.pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', costUsd: null, multiRunId: ma });
    await insertRun(a.pr.id, { status: 'done', ranAt: '2026-01-01T00:00:02Z', costUsd: 0.004, multiRunId: ma });
    expect(await listedCost(app, a.repo.id, a.pr.number)).toBeCloseTo(0.004, 10);

    const b = await setupRepoAndPr(pg.handle.db, workspaceId);
    const mb = await insertMultiRun(b.pr.id, '2026-01-01T00:00:00Z');
    await insertRun(b.pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', costUsd: null, multiRunId: mb });
    await insertRun(b.pr.id, { status: 'done', ranAt: '2026-01-01T00:00:02Z', costUsd: null, multiRunId: mb });
    expect(await listedCost(app, b.repo.id, b.pr.number)).toBeNull();
    await app.close();
  });

  it('AC-S6: legacy run (no multi_run_id) + batch runs → summed', async () => {
    const app = await appWith(new MockLLMProvider('openai'), true);
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const m = await insertMultiRun(pr.id, '2026-02-01T00:00:00Z');
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:00Z', costUsd: 0.002 });
    await insertRun(pr.id, { status: 'done', ranAt: '2026-02-01T00:00:01Z', costUsd: 0.003, multiRunId: m });
    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(0.005, 10);
    await app.close();
  });

  it('AC-S6: only legacy runs → their sum; PR without runs → null', async () => {
    const app = await appWith(new MockLLMProvider('openai'), true);
    const a = await setupRepoAndPr(pg.handle.db, workspaceId);
    await insertRun(a.pr.id, { status: 'done', ranAt: '2026-01-01T00:00:00Z', costUsd: 0.002 });
    expect(await listedCost(app, a.repo.id, a.pr.number)).toBeCloseTo(0.002, 10);
    const b = await setupRepoAndPr(pg.handle.db, workspaceId);
    expect(await listedCost(app, b.repo.id, b.pr.number)).toBeNull();
    await app.close();
  });

  it('AC-S8: POST /review {all:true} creates one multi_agent_runs row linked from every run', async () => {
    const app = await appWith(new MockLLMProvider('openai', { structured: REVIEW_FIXTURE }), true);
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app, 'MultiA');
    const b = await createAgent(app, 'MultiB');
    // seeded agents use providers without a mock (they would hang) → run only ours
    const all = (await app.inject({ method: 'GET', url: '/agents' })).json() as { id: string }[];
    for (const ag of all.filter((x) => x.id !== a.id && x.id !== b.id)) {
      await app.inject({ method: 'PUT', url: `/agents/${ag.id}`, payload: { enabled: false } });
    }
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { all: true } })
    ).json();
    expect(body.runs).toHaveLength(2);
    const runs = await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });

    const multi = await pg.handle.db
      .select()
      .from(t.multiAgentRuns)
      .where(eq(t.multiAgentRuns.prId, pr.id));
    expect(multi).toHaveLength(1);
    expect(runs).toHaveLength(body.runs.length);
    for (const r of runs) expect(r.multiRunId).toBe(multi[0]!.id);

    expect(runs.every((r) => r.status === 'done')).toBe(true);
    const expected = runs.reduce((acc, r) => acc + (r.costUsd ?? 0), 0);
    expect(expected).toBeGreaterThan(0);
    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(expected, 10);
    await app.close();
  });

  it('AC-S9: deleting the runs of the latest batch removes its multi_agent_runs row; cost drops by their cost', async () => {
    const app = await appWith(new MockLLMProvider('openai'), true);
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const old = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    const fresh = await insertMultiRun(pr.id, '2026-02-01T00:00:00Z');
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', costUsd: 0.01, multiRunId: old });
    const r1 = await insertRun(pr.id, { status: 'done', ranAt: '2026-02-01T00:00:01Z', costUsd: 0.002, multiRunId: fresh });
    const r2 = await insertRun(pr.id, { status: 'done', ranAt: '2026-02-01T00:00:02Z', costUsd: 0.003, multiRunId: fresh });

    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(0.015, 10);
    await app.inject({ method: 'DELETE', url: `/runs/${r1}` });
    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(0.013, 10);
    const stillThere = await pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.id, fresh));
    expect(stillThere).toHaveLength(1);

    await app.inject({ method: 'DELETE', url: `/runs/${r2}` });
    const gone = await pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.id, fresh));
    expect(gone).toHaveLength(0);
    expect(await listedCost(app, repo.id, pr.number)).toBeCloseTo(0.01, 10);
    await app.close();
  });
});

/** Review fixture with known severities, all grounded on line 11: 1 CRITICAL, 2 WARNING, 3 SUGGESTION. */
const SEVERITY_FIXTURE: Review = {
  verdict: 'comment',
  summary: 'Mixed severities.',
  score: 70,
  findings: (
    [
      ['CRITICAL', 'a'],
      ['WARNING', 'b'],
      ['WARNING', 'c'],
      ['SUGGESTION', 'd'],
      ['SUGGESTION', 'e'],
      ['SUGGESTION', 'f'],
    ] as const
  ).map(([severity, id]) => ({
    id: `sev-${id}`,
    severity,
    category: 'bug' as const,
    title: `Finding ${id}`,
    file: 'src/config.ts',
    start_line: 11,
    end_line: 11,
    rationale: 'because',
    confidence: 0.9,
    kind: 'finding' as const,
  })),
};

d('Severity counts (AC-SRV2..SRV4, Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function appWith(llm: MockLLMProvider) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        github: new MockGitHubClient(),
        llm: { openai: llm },
      },
    });
  }

  async function createAgent(app: Awaited<ReturnType<typeof appWith>>, name: string) {
    return (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'sec' },
      })
    ).json();
  }

  type Counts = { c: number | null; w: number | null; s: number | null };
  async function insertRun(
    prId: string,
    o: { status: string; ranAt: string; multiRunId?: string | null; counts?: Counts },
  ): Promise<string> {
    const [row] = await pg.handle.db
      .insert(t.agentRuns)
      .values({
        workspaceId,
        prId,
        provider: 'openai',
        model: 'gpt-4.1',
        status: o.status,
        ranAt: new Date(o.ranAt),
        multiRunId: o.multiRunId ?? null,
        criticalCount: o.counts?.c ?? null,
        warningCount: o.counts?.w ?? null,
        suggestionCount: o.counts?.s ?? null,
      })
      .returning();
    return row!.id;
  }

  async function insertMultiRun(prId: string, ranAt: string): Promise<string> {
    const [row] = await pg.handle.db
      .insert(t.multiAgentRuns)
      .values({ workspaceId, prId, ranAt: new Date(ranAt) })
      .returning();
    return row!.id;
  }

  async function listed(app: Awaited<ReturnType<typeof appWith>>, repoId: string, number: number) {
    const pulls = (await app.inject({ method: 'GET', url: `/repos/${repoId}/pulls` })).json();
    const p = pulls.find((x: { number: number }) => x.number === number);
    return {
      counts: p.findings_counts as { CRITICAL: number; WARNING: number; SUGGESTION: number } | null,
      ids: p.latest_run_ids as string[] | null,
    };
  }

  it('AC-SRV2: successful run stores per-severity counts that add up to findings_count', async () => {
    const app = await appWith(new MockLLMProvider('openai', { structured: SEVERITY_FIXTURE }));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'SevOk');
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(run!.status).toBe('done');
    expect(run!.criticalCount).toBe(1);
    expect(run!.warningCount).toBe(2);
    expect(run!.suggestionCount).toBe(3);
    expect(run!.criticalCount! + run!.warningCount! + run!.suggestionCount!).toBe(run!.findingsCount);
    await app.close();
  });

  it('AC-SRV3: failed run stores NULL in all three count columns', async () => {
    const app = await appWith(new FailingLLM('openai'));
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = await createAgent(app, 'SevFail');
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(run!.status).toBe('failed');
    expect(run!.criticalCount).toBeNull();
    expect(run!.warningCount).toBeNull();
    expect(run!.suggestionCount).toBeNull();
    await app.close();
  });

  it('AC-SRV4: batch of two done agents → per-level sums and both run ids', async () => {
    const app = await appWith(new MockLLMProvider('openai'));
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const m = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    const r1 = await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', multiRunId: m, counts: { c: 1, w: 2, s: 0 } });
    const r2 = await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:02Z', multiRunId: m, counts: { c: 2, w: 0, s: 5 } });
    const res = await listed(app, repo.id, pr.number);
    expect(res.counts).toEqual({ CRITICAL: 3, WARNING: 2, SUGGESTION: 5 });
    expect(typeof res.counts!.CRITICAL).toBe('number');
    expect([...res.ids!].sort()).toEqual([r1, r2].sort());
    await app.close();
  });

  it('AC-SRV4: one done + one failed agent → only the done one counts', async () => {
    const app = await appWith(new MockLLMProvider('openai'));
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const m = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    const ok = await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', multiRunId: m, counts: { c: 1, w: 1, s: 1 } });
    await insertRun(pr.id, { status: 'failed', ranAt: '2026-01-01T00:00:02Z', multiRunId: m });
    const res = await listed(app, repo.id, pr.number);
    expect(res.counts).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 1 });
    expect(res.ids).toEqual([ok]);
    await app.close();
  });

  it('AC-SRV4: older batch with findings, newer batch without done run → both null', async () => {
    const app = await appWith(new MockLLMProvider('openai'));
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const old = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    const fresh = await insertMultiRun(pr.id, '2026-02-01T00:00:00Z');
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', multiRunId: old, counts: { c: 4, w: 4, s: 4 } });
    await insertRun(pr.id, { status: 'running', ranAt: '2026-02-01T00:00:01Z', multiRunId: fresh });
    const res = await listed(app, repo.id, pr.number);
    expect(res.counts).toBeNull();
    expect(res.ids).toBeNull();
    await app.close();
  });

  it('AC-SRV4: newer batch with one of two agents done → partial sum of that one', async () => {
    const app = await appWith(new MockLLMProvider('openai'));
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const old = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    const fresh = await insertMultiRun(pr.id, '2026-02-01T00:00:00Z');
    await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', multiRunId: old, counts: { c: 9, w: 9, s: 9 } });
    const done = await insertRun(pr.id, { status: 'done', ranAt: '2026-02-01T00:00:01Z', multiRunId: fresh, counts: { c: 0, w: 3, s: 1 } });
    await insertRun(pr.id, { status: 'running', ranAt: '2026-02-01T00:00:02Z', multiRunId: fresh });
    const res = await listed(app, repo.id, pr.number);
    expect(res.counts).toEqual({ CRITICAL: 0, WARNING: 3, SUGGESTION: 1 });
    expect(res.ids).toEqual([done]);
    await app.close();
  });

  it('AC-SRV4: PR without runs, or only legacy runs (no multi_run_id) → both null', async () => {
    const app = await appWith(new MockLLMProvider('openai'));
    const a = await setupRepoAndPr(pg.handle.db, workspaceId);
    await insertRun(a.pr.id, { status: 'done', ranAt: '2026-01-01T00:00:00Z', counts: { c: 1, w: 1, s: 1 } });
    const ra = await listed(app, a.repo.id, a.pr.number);
    expect(ra.counts).toBeNull();
    expect(ra.ids).toBeNull();
    const b = await setupRepoAndPr(pg.handle.db, workspaceId);
    const rb = await listed(app, b.repo.id, b.pr.number);
    expect(rb.counts).toBeNull();
    expect(rb.ids).toBeNull();
    await app.close();
  });

  it('AC-SRV4: done runs with NULL counts only → findings_counts null, latest_run_ids set', async () => {
    const app = await appWith(new MockLLMProvider('openai'));
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const m = await insertMultiRun(pr.id, '2026-01-01T00:00:00Z');
    const r1 = await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:01Z', multiRunId: m });
    const r2 = await insertRun(pr.id, { status: 'done', ranAt: '2026-01-01T00:00:02Z', multiRunId: m });
    const res = await listed(app, repo.id, pr.number);
    expect(res.counts).toBeNull();
    expect([...res.ids!].sort()).toEqual([r1, r2].sort());
    await app.close();
  });
});
