import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type {
  ConventionCandidate,
  ConventionList,
  ConventionScanResult,
  LLMProvider,
  Skill,
  SkillVersion,
} from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { ExternalServiceError } from '../src/platform/errors.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import { DrizzleConventionsRepository } from '../src/modules/conventions/repository.js';

const d = (await dockerAvailable()) ? describe : describe.skip;
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const SHA = 'c0ffee1234567890';

const FILES: Record<string, string> = {
  'src/users.ts': 'export async function getUser(id: string) {\n  const user = await repo.find(id);\n  if (!user) throw new NotFoundError("User not found");\n  return user;\n}\n',
  'src/orders.ts': 'export const ORDER_LIMIT = 50;\n\nexport function listOrders(workspaceId: string) {\n  return db.select().where(eq(orders.workspaceId, workspaceId));\n}\n',
  'src/secret.ts': 'export const hidden = "real file, never sent";\n',
  'tsconfig.json': '{ "compilerOptions": { "strict": true, "paths": { "@/*": ["src/*"] } } }\n',
  '.prettierrc': '{ "singleQuote": true }\n',
  'package.json': '{ "name": "acme-api" }\n',
};
const SAMPLES = ['src/users.ts', 'src/orders.ts'];

type Raw = { rule: string; category: string; evidence_path: string; evidence_snippet: string; confidence: number };
const NOT_FOUND: Raw = {
  rule: 'Throw NotFoundError when a record is missing',
  category: 'errors',
  evidence_path: 'src/users.ts',
  evidence_snippet: 'if (!user) throw new NotFoundError("User not found");',
  confidence: 0.9,
};
const SCOPED: Raw = {
  rule: 'Scope every query by workspaceId',
  category: 'data',
  evidence_path: 'src/orders.ts',
  evidence_snippet: 'return db.select().where(eq(orders.workspaceId, workspaceId));',
  confidence: 0.7,
};
const CONSTANTS: Raw = {
  rule: 'Name limits as UPPER_CASE constants',
  category: 'naming',
  evidence_path: 'src/orders.ts',
  evidence_snippet: 'export const ORDER_LIMIT = 50;',
  confidence: 0.5,
};

d('conventions API', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let clone: string;
  let wsId: string;
  let foreignConventionId: string;
  let seq = 0;

  // The LLM the app sees delegates to `llm`, so each test can install its own fixture.
  let llm = new MockLLMProvider('openai');
  let anthropic = new MockLLMProvider('anthropic');
  const delegate = (get: () => MockLLMProvider): LLMProvider => ({
    get id() { return get().id; },
    listModels: () => get().listModels(),
    complete: (req) => get().complete(req),
    completeStructured: (req) => get().completeStructured(req),
    embed: (texts) => get().embed(texts),
  });
  const answer = (conventions: Raw[], provider: 'openai' | 'anthropic' = 'openai') => {
    const mock = new MockLLMProvider(provider, { structuredBySchema: { ConventionExtraction: { conventions } } });
    if (provider === 'openai') llm = mock;
    else anthropic = mock;
    return mock;
  };

  // repo-intel stub: `indexed` repos get the samples, every other repo looks not indexed.
  const indexed = new Set<string>();
  const sampleCalls: { repoId: string; n: number }[] = [];
  const intelBase = {
    async getConventionSamples(repoId: string, n: number) {
      sampleCalls.push({ repoId, n });
      return indexed.has(repoId) ? SAMPLES : [];
    },
    async getIndexState(repoId: string) {
      return {
        repoId, lastIndexedSha: SHA, indexerVersion: 1, updatedAt: new Date(),
        status: 'full', filesIndexed: 2, filesSkipped: 0, durationMs: 1,
      };
    },
  };
  const repoIntel = new Proxy(intelBase, {
    get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : async () => []),
  }) as unknown as RepoIntel;

  beforeAll(async () => {
    clone = mkdtempSync(join(tmpdir(), 'conventions-clone-'));
    for (const [rel, text] of Object.entries(FILES)) {
      mkdirSync(join(clone, rel, '..'), { recursive: true });
      writeFileSync(join(clone, rel), text);
    }
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    wsId = ws!.id;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        repoIntel,
        llm: { openai: delegate(() => llm), anthropic: delegate(() => anthropic) },
      },
    });
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [foreignRepo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: other!.id, owner: 'evil', name: 'x', fullName: 'evil/x', clonePath: clone })
      .returning();
    const [foreign] = await pg.handle.db
      .insert(t.conventions)
      .values({
        workspaceId: other!.id, repoId: foreignRepo!.id, rule: 'foreign rule', evidencePath: 'src/users.ts',
        evidenceSnippet: 'x', confidence: 0.5, accepted: true,
      })
      .returning();
    foreignConventionId = foreign!.id;
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
    if (clone) rmSync(clone, { recursive: true, force: true });
  });
  beforeEach(() => {
    answer([]);
  });

  const call = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', url: string, payload?: object) => {
    const res = await app.inject({ method, url, ...(payload ? { payload } : {}) });
    return { status: res.statusCode, body: res.body ? res.json() : undefined };
  };
  const newRepo = async ({ isIndexed = true } = {}) => {
    const name = `api-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: wsId, owner: 'acme', name, fullName: `acme/${name}`, clonePath: clone })
      .returning();
    if (isIndexed) indexed.add(repo!.id);
    return repo!;
  };
  const scan = async (repoId: string) => call('POST', `/repos/${repoId}/conventions/scan`);
  const list = async (repoId: string): Promise<ConventionList> => (await call('GET', `/repos/${repoId}/conventions`)).body;
  const accept = async (id: string, accepted = true) => call('PATCH', `/conventions/${id}`, { accepted });
  const promptOf = (mock: MockLLMProvider) =>
    (mock.calls[0]!.req as { messages: { content: string }[] }).messages.map((m) => m.content).join('\n');
  const skillCount = async () => (await pg.handle.db.select().from(t.skills)).length;

  it('AC-C1: scan stores the checked candidates and GET returns the same list, by confidence', async () => {
    const repo = await newRepo();
    expect(await list(repo.id)).toEqual({ items: [], scanned_at: null });

    answer([CONSTANTS, NOT_FOUND, SCOPED, { ...SCOPED, rule: 'Bad evidence', evidence_snippet: 'not in the file' }]);
    const res = await scan(repo.id);
    expect(res.status).toBe(200);
    const result: ConventionScanResult = res.body;
    expect(result.sample_files).toBe(SAMPLES.length);
    expect(result.dropped).toBe(1);
    expect(result.items.map((c) => c.rule)).toEqual([NOT_FOUND.rule, SCOPED.rule, CONSTANTS.rule]);
    expect(result.items.every((c) => c.accepted === false)).toBe(true);

    const stored = await list(repo.id);
    expect(stored.items).toEqual(result.items);
    expect(typeof stored.scanned_at).toBe('string');
  });

  it('AC-C5: every stored candidate has a path, a snippet, lines that point at it and the indexed commit', async () => {
    const repo = await newRepo();
    answer([NOT_FOUND, SCOPED]);
    const { items } = (await scan(repo.id)).body as ConventionScanResult;
    expect(items.find((c) => c.rule === NOT_FOUND.rule)).toMatchObject({
      evidence_path: 'src/users.ts', evidence_snippet: NOT_FOUND.evidence_snippet,
      evidence_start_line: 3, evidence_end_line: 3, commit_sha: SHA, category: 'errors',
    });
    expect(items.find((c) => c.rule === SCOPED.rule)).toMatchObject({ evidence_start_line: 4, evidence_end_line: 4, commit_sha: SHA });
    for (const c of items) expect(typeof c.created_at).toBe('string');
  });

  it('AC-C6: a real repo file that was not sent, a missing snippet or a blank rule are dropped with one model call', async () => {
    const repo = await newRepo();
    const mock = answer([
      { ...NOT_FOUND, evidence_path: 'src/secret.ts', evidence_snippet: 'export const hidden' },
      { ...SCOPED, evidence_snippet: '   ' },
      { ...SCOPED, rule: ' ' },
      CONSTANTS,
    ]);
    const result: ConventionScanResult = (await scan(repo.id)).body;
    expect(result.dropped).toBe(3);
    expect(result.items.map((c) => c.rule)).toEqual([CONSTANTS.rule]);
    expect(mock.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);
  });

  it('AC-C7: sends the samples and root configs in one call with the model resolved for conventions', async () => {
    const repo = await newRepo();
    const mock = answer([NOT_FOUND]);
    await scan(repo.id);
    expect(sampleCalls.at(-1)).toEqual({ repoId: repo.id, n: 12 });
    expect(mock.calls).toHaveLength(1);
    const req = mock.calls[0]!.req as { model: string; schemaName: string };
    expect(req.schemaName).toBe('ConventionExtraction');
    expect(req.model).toBe('gpt-5.4');
    const prompt = promptOf(mock);
    expect(prompt).toContain('src/users.ts');
    expect(prompt).toContain('repo.find(id)');
    expect(prompt).toContain('"strict": true');
    expect(prompt).toContain('singleQuote');
    expect(prompt).not.toContain('acme-api');
    expect(prompt).not.toContain('real file, never sent');

    // The workspace choice wins over the default: nothing is hard-coded.
    await call('PUT', '/settings', { feature_models: { conventions: { provider: 'anthropic', model: 'claude-test' } } });
    const other = answer([NOT_FOUND], 'anthropic');
    try {
      await scan(repo.id);
      expect(other.calls).toHaveLength(1);
      expect((other.calls[0]!.req as { model: string }).model).toBe('claude-test');
    } finally {
      await call('PUT', '/settings', { feature_models: {} });
    }
  });

  it('AC-C11: not indexed → 409 and no model call; model error → 502 and the list stays', async () => {
    const cold = await newRepo({ isIndexed: false });
    const mock = answer([NOT_FOUND]);
    const res = await scan(cold.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Repo is not indexed yet');
    expect(mock.calls).toHaveLength(0);

    const repo = await newRepo();
    answer([NOT_FOUND, SCOPED]);
    const before = await (async () => { await scan(repo.id); return list(repo.id); })();
    await accept(before.items[0]!.id);
    const failing = answer([]);
    failing.completeStructured = async () => {
      throw new ExternalServiceError('model is down');
    };
    const failed = await scan(repo.id);
    expect(failed.status).toBe(502);
    expect(failed.body.error.message).toContain('model is down');
    const after = await list(repo.id);
    expect(after.items.map((c) => [c.id, c.accepted])).toEqual(before.items.map((c, i) => [c.id, i === 0]));
  });

  it('AC-C11: samples that cannot be read → 409, no model call, the list stays', async () => {
    const repo = await newRepo();
    answer([NOT_FOUND, SCOPED]);
    await scan(repo.id);
    const before = await list(repo.id);
    const empty = mkdtempSync(join(tmpdir(), 'conventions-empty-'));
    try {
      await pg.handle.db.update(t.repos).set({ clonePath: empty }).where(eq(t.repos.id, repo.id));
      const mock = answer([CONSTANTS]);
      const res = await scan(repo.id);
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe('Repo is not indexed yet');
      expect(mock.calls).toHaveLength(0);
      expect(await list(repo.id)).toEqual(before);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('AC-C12: re-scan keeps accepted and pending candidates, adds new ones and repeats no known rule', async () => {
    const repo = await newRepo();
    answer([NOT_FOUND, SCOPED]);
    const first: ConventionScanResult = (await scan(repo.id)).body;
    const kept = first.items.find((c) => c.rule === NOT_FOUND.rule)!;
    const pending = first.items.find((c) => c.rule === SCOPED.rule)!;
    await accept(kept.id);
    const skillRule = 'Prefer named exports over default exports';
    await call('POST', '/skills', { name: `house-${seq}`, type: 'convention', body: `# House\n\n## ${skillRule}\nDefault exports are hard to grep.\n` });

    const mock = answer([
      { ...NOT_FOUND, rule: NOT_FOUND.rule.toUpperCase() },
      { ...SCOPED, rule: `  ${SCOPED.rule.toLowerCase()} ` },
      { ...CONSTANTS, rule: skillRule },
      CONSTANTS,
    ]);
    const second: ConventionScanResult = (await scan(repo.id)).body;
    const prompt = promptOf(mock);
    expect(prompt).toContain(NOT_FOUND.rule);
    expect(prompt).toContain(SCOPED.rule);
    expect(prompt).toContain(skillRule);
    expect(second.dropped).toBe(3);

    const now = await list(repo.id);
    expect(now.items.map((c) => c.rule).sort()).toEqual([CONSTANTS.rule, NOT_FOUND.rule, SCOPED.rule].sort());
    expect(now.items.find((c) => c.rule === NOT_FOUND.rule)).toEqual({ ...kept, accepted: true });
    expect(now.items.find((c) => c.rule === SCOPED.rule)).toEqual(pending);
  });

  it('AC-C12: addCandidates skips a rule the repo already has (two scans at once)', async () => {
    const repo = await newRepo();
    const repository = new DrizzleConventionsRepository(pg.handle.db);
    const row = {
      rule: SCOPED.rule, category: 'data', evidencePath: SCOPED.evidence_path, evidenceSnippet: SCOPED.evidence_snippet,
      evidenceStartLine: 4, evidenceEndLine: 4, confidence: 0.9, commitSha: null,
    };
    expect(await repository.addCandidates(wsId, repo.id, [row])).toBe(1);
    expect(await repository.addCandidates(wsId, repo.id, [{ ...row, rule: SCOPED.rule.toUpperCase() }])).toBe(0);
    expect((await list(repo.id)).items).toHaveLength(1);
  });

  it('AC-C2: PATCH sets and clears accepted, DELETE removes; unknown and foreign ids are 404', async () => {
    const repo = await newRepo();
    answer([NOT_FOUND, SCOPED]);
    const [a, b] = ((await scan(repo.id)).body as ConventionScanResult).items;
    const set = await accept(a!.id);
    expect(set.status).toBe(200);
    expect((set.body as ConventionCandidate).accepted).toBe(true);
    expect(((await accept(a!.id, false)).body as ConventionCandidate).accepted).toBe(false);

    expect((await call('DELETE', `/conventions/${b!.id}`)).body).toEqual({ ok: true });
    expect((await list(repo.id)).items.map((c) => c.id)).toEqual([a!.id]);

    for (const id of [UNKNOWN_ID, foreignConventionId, b!.id]) {
      expect((await accept(id)).status).toBe(404);
      expect((await call('DELETE', `/conventions/${id}`)).status).toBe(404);
    }
    const [foreign] = await pg.handle.db.select().from(t.conventions).where(eq(t.conventions.id, foreignConventionId));
    expect(foreign!.accepted).toBe(true);
  });

  it('AC-C2: an unknown repo is 404 on every repo route', async () => {
    expect((await call('GET', `/repos/${UNKNOWN_ID}/conventions`)).status).toBe(404);
    expect((await scan(UNKNOWN_ID)).status).toBe(404);
    expect((await call('POST', `/repos/${UNKNOWN_ID}/conventions/skill`, { name: 'x', convention_ids: [UNKNOWN_ID] })).status).toBe(404);
  });

  it('AC-C3: invalid ids → 422 and nothing changes; the skill uses only the given accepted candidates', async () => {
    const repo = await newRepo();
    const otherRepo = await newRepo();
    answer([NOT_FOUND, SCOPED, CONSTANTS]);
    const items = ((await scan(repo.id)).body as ConventionScanResult).items;
    const [notFound, scoped, constants] = [NOT_FOUND, SCOPED, CONSTANTS].map((r) => items.find((c) => c.rule === r.rule)!);
    await accept(notFound.id);
    await accept(scoped.id);
    answer([NOT_FOUND]);
    const [elsewhere] = ((await scan(otherRepo.id)).body as ConventionScanResult).items;
    await accept(elsewhere!.id);

    const skillsBefore = await skillCount();
    const make = (ids: string[]) => call('POST', `/repos/${repo.id}/conventions/skill`, { name: 'api-conventions', convention_ids: ids });
    for (const ids of [[notFound.id, constants.id], [notFound.id, UNKNOWN_ID], [notFound.id, foreignConventionId], [notFound.id, elsewhere!.id]]) {
      expect((await make(ids)).status).toBe(422);
    }
    expect((await call('POST', `/repos/${repo.id}/conventions/skill`, { name: '  ', convention_ids: [notFound.id] })).status).toBe(422);
    expect((await make([])).status).toBe(422);
    expect(await skillCount()).toBe(skillsBefore);
    expect((await list(repo.id)).items).toHaveLength(3);

    const res = await call('POST', `/repos/${repo.id}/conventions/skill`, {
      name: 'api-conventions', description: 'Two rules', convention_ids: [scoped.id, notFound.id],
    });
    expect(res.status).toBe(201);
    const skill: Skill = res.body;
    expect(skill.body.indexOf(SCOPED.rule)).toBeLessThan(skill.body.indexOf(NOT_FOUND.rule));
    expect(skill.body).toContain(`House conventions for \`${repo.fullName}\``);
    expect(skill.body).toContain('Detected in `src/users.ts:3-3`');
    expect(skill.body).not.toContain(CONSTANTS.rule);
    expect((await list(repo.id)).items.map((c) => c.id)).toEqual([constants.id]);
    expect((await list(otherRepo.id)).items.map((c) => c.id)).toEqual([elsewhere!.id]);
  });

  it('AC-C9: the skill is type=convention, source=extracted, enabled, with evidence files and version 1', async () => {
    const repo = await newRepo();
    // Own rule texts: earlier tests turned the shared fixtures into a convention skill, which makes them known rules.
    const own = (raw: Raw) => ({ ...raw, rule: `${raw.rule} (AC-C9)` });
    answer([own(NOT_FOUND), own(SCOPED), own(CONSTANTS)]);
    const items = ((await scan(repo.id)).body as ConventionScanResult).items;
    expect(items).toHaveLength(3);
    for (const c of items) await accept(c.id);
    const res = await call('POST', `/repos/${repo.id}/conventions/skill`, {
      name: 'acme-conventions', convention_ids: items.map((c) => c.id),
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'acme-conventions', description: '', type: 'convention', source: 'extracted', enabled: true, version: 1,
    });
    expect([...(res.body as Skill).evidence_files!].sort()).toEqual(['src/orders.ts', 'src/users.ts']);
    const versions: SkillVersion[] = (await call('GET', `/skills/${res.body.id}/versions`)).body;
    expect(versions.map((v) => v.version)).toEqual([1]);
    expect((await call('GET', `/skills/${res.body.id}`)).body).toMatchObject({ source: 'extracted', enabled: true });
  });

  it('AC-C9: the public POST /skills still does not accept source=extracted', async () => {
    const res = await call('POST', '/skills', { name: 'x', type: 'convention', body: 'b', source: 'extracted' });
    expect(res.status).toBe(422);
  });
});
