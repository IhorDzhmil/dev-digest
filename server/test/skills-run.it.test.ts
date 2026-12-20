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

d('skills in a review run', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const llm = new MockLLMProvider('openai', { structured: REVIEW });
  let seq = 0;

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

  const post = async (url: string, payload: object) =>
    (await app.inject({ method: 'POST', url, payload })).json();

  /** Runs an agent with the given skills linked and returns its trace and the sent user message. */
  async function run(skillIds: string[]) {
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces);
    const name = `skills-run-${seq++}`;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws!.id, repoId: repo!.id, number: 1, title: 'T', author: 'a',
        branch: 'b', base: 'main', headSha: 'sha',
      })
      .returning();
    const agent = await post('/agents', { name, provider: 'openai', model: 'm', system_prompt: 'p' });
    await post(`/agents/${agent.id}/skills`, { skill_ids: skillIds });
    await post(`/pulls/${pr!.id}/review`, { agentId: agent.id });
    const [finished] = await waitForPrRuns(db, pr!.id, { expected: 1 });
    expect(finished!.status).toBe('done');
    const trace = (await app.inject({ method: 'GET', url: `/runs/${finished!.id}/trace` })).json();
    const sent = llm.calls.at(-1)!.req as { messages: { content: string }[] };
    return { trace, user: sent.messages[1]!.content, log: trace.log.map((l: { msg: string }) => l.msg) };
  }

  const skill = (name: string, enabled = true) =>
    post('/skills', { name, description: `${name} description`, type: 'custom', body: `${name} body`, enabled });

  it('AC-S15/AC-S16: sends enabled linked skills in order and reports them', async () => {
    const [a, b, off] = [await skill('alpha'), await skill('beta'), await skill('gamma-off', false)];
    await skill('delta-unlinked');
    const { trace, user, log } = await run([b.id, off.id, a.id]);

    const block = '### beta\nbeta description\n\nbeta body\n\n### alpha\nalpha description\n\nalpha body';
    expect(user).toContain(`## Skills / rules\n${block}`);
    expect(trace.prompt_assembly).toMatchObject({ skills: block, skills_tokens: 42 });
    expect(log).toContain('skills: 2 attached (42 tokens): beta, alpha');
    for (const name of ['gamma-off', 'delta-unlinked']) {
      expect(JSON.stringify(trace)).not.toContain(name);
    }
  });

  it('AC-S16: without skills there is no block', async () => {
    const { trace, user, log } = await run([]);
    expect(user).not.toContain('## Skills / rules');
    expect(trace.prompt_assembly).toMatchObject({ skills: null, skills_tokens: null });
    expect(log).toContain('skills: none attached');
  });
});
