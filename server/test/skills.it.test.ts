import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { AgentListItem, Skill, SkillListItem, SkillVersion } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient } from '../src/adapters/mocks.js';

const d = (await dockerAvailable()) ? describe : describe.skip;
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

d('skills API', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let foreignSkillId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { git: new MockGitClient() },
    });
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: other!.id, name: 'foreign', description: '', type: 'custom', source: 'manual', body: 'x' })
      .returning();
    foreignSkillId = foreign!.id;
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) => {
    const res = await app.inject({ method, url, ...(payload ? { payload } : {}) });
    return { status: res.statusCode, body: res.json() };
  };
  const createSkill = async (extra: object = {}): Promise<Skill> => {
    const res = await call('POST', '/skills', { name: 'rule', type: 'custom', body: 'v1 text', ...extra });
    expect(res.status).toBe(201);
    return res.body;
  };
  const createAgent = async (): Promise<string> =>
    (await call('POST', '/agents', { name: 'A', provider: 'openai', model: 'm', system_prompt: 'p' })).body.id;
  const versions = async (id: string): Promise<SkillVersion[]> =>
    (await call('GET', `/skills/${id}/versions`)).body;

  it('AC-S1: creates, reads, updates and deletes; unknown and foreign ids are 404', async () => {
    const skill = await createSkill({ description: 'd' });
    expect(skill).toMatchObject({ source: 'manual', enabled: true, version: 1, vetted_at: null });
    expect((await call('PUT', `/skills/${skill.id}`, { name: 'new' })).body).toMatchObject({ name: 'new', description: 'd' });
    const list: SkillListItem[] = (await call('GET', '/skills')).body;
    expect(list.map((s) => s.id)).toContain(skill.id);
    expect(list.map((s) => s.id)).not.toContain(foreignSkillId);
    expect((await call('DELETE', `/skills/${skill.id}`)).status).toBe(200);
    for (const id of [skill.id, foreignSkillId, UNKNOWN_ID]) {
      expect((await call('GET', `/skills/${id}`)).status).toBe(404);
      expect((await call('PUT', `/skills/${id}`, { name: 'x' })).status).toBe(404);
      expect((await call('DELETE', `/skills/${id}`)).status).toBe(404);
      expect((await call('GET', `/skills/${id}/versions`)).status).toBe(404);
      expect((await call('GET', `/skills/${id}/agents`)).status).toBe(404);
      expect((await call('POST', `/skills/${id}/restore`, { version: 1 })).status).toBe(404);
    }
  });

  it('AC-S1: rejects a blank name or body, an oversized body and a NUL character', async () => {
    for (const bad of [{ name: ' ' }, { body: ' \n' }, { body: 'x'.repeat(64 * 1024 + 1) }, { body: 'a\0b' }]) {
      const res = await call('POST', '/skills', { name: 'n', type: 'custom', body: 'b', ...bad });
      expect(res.status).toBe(422);
    }
  });

  it('AC-S2/AC-S3: only a changed body adds a version, newest first', async () => {
    const { id } = await createSkill();
    await call('PUT', `/skills/${id}`, { name: 'n', description: 'd', type: 'security', enabled: false, message: 'no' });
    await call('PUT', `/skills/${id}`, { body: 'v1 text', message: 'same body' });
    expect(await versions(id)).toHaveLength(1);
    expect((await call('PUT', `/skills/${id}`, { body: 'v2 text', message: ' Better ' })).body.version).toBe(2);
    await call('PUT', `/skills/${id}`, { body: 'v3 text', message: '  ' });
    expect((await versions(id)).map((v) => [v.version, v.body, v.message])).toEqual([
      [3, 'v3 text', null],
      [2, 'v2 text', 'Better'],
      [1, 'v1 text', null],
    ]);
  });

  it('AC-S4: restore adds a version and keeps the history', async () => {
    const { id } = await createSkill();
    await call('PUT', `/skills/${id}`, { body: 'v2 text' });
    const restored = await call('POST', `/skills/${id}/restore`, { version: 1 });
    expect(restored.body).toMatchObject({ version: 3, body: 'v1 text' });
    await call('POST', `/skills/${id}/restore`, { version: 1 });
    const history = await versions(id);
    expect(history.map((v) => v.version)).toEqual([3, 2, 1]);
    expect(history[0]!.message).toBe('Restored from v1');
    expect((await call('POST', `/skills/${id}/restore`, { version: 99 })).status).toBe(404);
  });

  it('AC-S5: parallel body updates get consecutive versions', async () => {
    const { id } = await createSkill();
    await Promise.all([1, 2, 3, 4, 5].map((n) => call('PUT', `/skills/${id}`, { body: `parallel ${n}` })));
    expect((await versions(id)).map((v) => v.version)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it('AC-S6: counts come from the links and include disabled skills', async () => {
    const [on, off] = [await createSkill(), await createSkill({ enabled: false })];
    const [a, b] = [await createAgent(), await createAgent()];
    await call('POST', `/agents/${a}/skills`, { skill_ids: [on.id, off.id] });
    await call('POST', `/agents/${b}/skills`, { skill_ids: [on.id] });
    const skills: SkillListItem[] = (await call('GET', '/skills')).body;
    expect(skills.find((s) => s.id === on.id)!.agents_count).toBe(2);
    expect(skills.find((s) => s.id === off.id)!.agents_count).toBe(1);
    const agents: AgentListItem[] = (await call('GET', '/agents')).body;
    expect(agents.find((x) => x.id === a)!.skill_count).toBe(2);
    expect(agents.find((x) => x.name === 'General Reviewer')!.skill_count).toBe(0);
    expect((await call('GET', `/skills/${on.id}/agents`)).body).toHaveLength(2);
  });

  it('AC-S7: deleting a skill removes its links and versions, agents stay', async () => {
    const skill = await createSkill();
    const agent = await createAgent();
    await call('POST', `/agents/${agent}/skills`, { skill_ids: [skill.id] });
    await call('DELETE', `/skills/${skill.id}`);
    expect((await call('GET', `/agents/${agent}/skills`)).body).toEqual([]);
    const left = await pg.handle.db.select().from(t.skillVersions).where(eq(t.skillVersions.skillId, skill.id));
    expect(left).toEqual([]);
  });

  it('AC-S8: rejects unknown, foreign and repeated skills and keeps the old links', async () => {
    const skill = await createSkill();
    const agent = await createAgent();
    await call('POST', `/agents/${agent}/skills`, { skill_ids: [skill.id] });
    for (const ids of [[UNKNOWN_ID], [skill.id, foreignSkillId], [skill.id, skill.id]]) {
      expect((await call('POST', `/agents/${agent}/skills`, { skill_ids: ids })).status).toBe(422);
    }
    expect((await call('POST', `/agents/${agent}/skills`, { skill_id: foreignSkillId })).status).toBe(422);
    expect((await call('GET', `/agents/${agent}/skills`)).body).toHaveLength(1);
  });

  it('AC-S9: changing links does not change the agent version', async () => {
    const [x, y] = [await createSkill(), await createSkill()];
    const agent = await createAgent();
    await call('POST', `/agents/${agent}/skills`, { skill_ids: [x.id, y.id] });
    const links = await call('POST', `/agents/${agent}/skills`, { skill_ids: [y.id, x.id] });
    expect(links.body.map((l: { skill_id: string }) => l.skill_id)).toEqual([y.id, x.id]);
    expect((await call('GET', `/agents/${agent}`)).body.version).toBe(1);
    expect((await call('GET', `/agents/${agent}/versions`)).body).toHaveLength(1);
  });

  it('AC-S10: the import preview saves nothing', async () => {
    const before = (await call('GET', '/skills')).body.length;
    const content_base64 = Buffer.from('# Rule\nText').toString('base64');
    const res = await call('POST', '/skills/import/preview', { filename: 'rule.md', content_base64 });
    expect(res.body).toMatchObject({ name: 'Rule', ignored_files: [] });
    expect((await call('GET', '/skills')).body).toHaveLength(before);
  });

  it('AC-S10: the import route accepts more than the app-wide 1 MB', async () => {
    const content_base64 = Buffer.alloc(1_500_000, 'a').toString('base64');
    const res = await call('POST', '/skills/import/preview', { filename: 'big.md', content_base64 });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toContain('64 KB');
  });

  it('AC-S14: an imported skill starts disabled and is vetted once', async () => {
    const skill = await createSkill({ source: 'imported_file', enabled: true });
    expect(skill).toMatchObject({ enabled: false, vetted_at: null });
    const put = async (patch: object): Promise<Skill> => (await call('PUT', `/skills/${skill.id}`, patch)).body;
    expect((await put({ body: 'edited' })).vetted_at).toBeNull();
    const { vetted_at } = await put({ enabled: true });
    expect(vetted_at).toEqual(expect.any(String));
    expect((await put({ enabled: false })).vetted_at).toBe(vetted_at);
    expect((await put({ enabled: true, body: 'again' })).vetted_at).toBe(vetted_at);

    const manual = await createSkill({ enabled: false });
    expect((await call('PUT', `/skills/${manual.id}`, { enabled: true })).body.vetted_at).toBeNull();
  });

  it('seeds the three API-contract skills once, enabled, with version 1 and no agents', async () => {
    await seed(pg.handle.db);
    const names = ['breaking-change', 'response-schema', 'semver-discipline'];
    const list: SkillListItem[] = (await call('GET', '/skills')).body;
    const seeded = list.filter((s) => names.includes(s.name));
    expect(seeded.map((s) => s.name).sort()).toEqual(names);
    for (const s of seeded) {
      expect(s).toMatchObject({ type: 'rubric', source: 'manual', enabled: true, version: 1, agents_count: 0 });
      const v = await versions(s.id);
      expect(v).toHaveLength(1);
      expect(v[0]!.body).toBe((await call('GET', `/skills/${s.id}`)).body.body);
    }
  });
});
