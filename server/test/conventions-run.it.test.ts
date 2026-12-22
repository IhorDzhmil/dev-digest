import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const REVIEW = { verdict: 'approve', summary: 'ok', score: 100, findings: [] };
const RULE = 'Throw NotFoundError when a record is missing';

d('extracted convention skill in a review run', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const llm = new MockLLMProvider('openai', { structured: REVIEW });

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), llm: { openai: llm }, tokenizer: { count: () => 42 } },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const post = async (url: string, payload: object) => {
    const res = await app.inject({ method: 'POST', url, payload });
    return { status: res.statusCode, body: res.json() };
  };

  it('AC-C4/AC-C9: the extracted skill links to an agent and shows in the run trace', async () => {
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces);
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'conv-run', fullName: 'acme/conv-run' })
      .returning();
    const [conv] = await db
      .insert(t.conventions)
      .values({
        workspaceId: ws!.id, repoId: repo!.id, rule: RULE, category: 'errors',
        evidencePath: 'src/users.ts', evidenceSnippet: 'if (!user) throw new NotFoundError();',
        evidenceStartLine: 3, evidenceEndLine: 3, commitSha: 'sha', confidence: 0.9, accepted: true,
      })
      .returning();

    const created = await post(`/repos/${repo!.id}/conventions/skill`, {
      name: 'conv-run-conventions', description: 'House rules', convention_ids: [conv!.id],
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ type: 'convention', source: 'extracted', enabled: true, version: 1 });

    const agent = (await post('/agents', { name: 'conv-agent', provider: 'openai', model: 'm', system_prompt: 'p' })).body;
    const linked = await post(`/agents/${agent.id}/skills`, { skill_ids: [created.body.id] });
    expect(linked.status).toBeLessThan(300);

    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws!.id, repoId: repo!.id, number: 1, title: 'T', author: 'a',
        branch: 'b', base: 'main', headSha: 'sha',
      })
      .returning();
    await post(`/pulls/${pr!.id}/review`, { agentId: agent.id });
    const [finished] = await waitForPrRuns(db, pr!.id, { expected: 1 });
    expect(finished!.status).toBe('done');

    const trace = (await app.inject({ method: 'GET', url: `/runs/${finished!.id}/trace` })).json();
    expect(trace.prompt_assembly.skills).toContain('### conv-run-conventions\nHouse rules');
    expect(trace.prompt_assembly.skills).toContain(RULE);
    const sent = llm.calls.at(-1)!.req as { messages: { content: string }[] };
    expect(sent.messages[1]!.content).toContain('## Skills / rules\n### conv-run-conventions');
  });
});
