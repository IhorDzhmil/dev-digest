/**
 * The index is replaced in one transaction: a write that fails halfway, or a second indexing
 * job for the same repo, must never leave a review with an empty or mixed index.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { withFailingWrite } from './helpers/failing-write.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { DrizzleRepoIntelRepository } from '../src/modules/repo-intel/repository.js';
import { runFullIndex } from '../src/modules/repo-intel/pipeline/full.js';
import { runIncremental } from '../src/modules/repo-intel/pipeline/incremental.js';
import type { IndexerDeps } from '../src/modules/repo-intel/ports.js';
import { codeParser } from '../src/platform/container.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('repo-intel index writes are atomic', () => {
  let pg: PgFixture;
  let root: string;
  let repoId: string;
  let deps: IndexerDeps;
  let repoSeq = 0;

  let head: string;
  let changed: string[];
  let graphError: Error | null;

  const full = () => runFullIndex(deps, { repoId });
  const incremental = () => runIncremental(deps, { repoId });

  async function writeSource(rel: string, text: string) {
    await mkdir(join(root, 'src'), { recursive: true });
    await writeFile(join(root, rel), text);
  }

  async function readIndex() {
    const db = pg.handle.db;
    const symbols = await db.select().from(t.symbols).where(eq(t.symbols.repoId, repoId));
    const refs = await db.select().from(t.references).where(eq(t.references.repoId, repoId));
    const edges = await db.select().from(t.fileEdges).where(eq(t.fileEdges.repoId, repoId));
    const ranks = await db.select().from(t.fileRank).where(eq(t.fileRank.repoId, repoId));
    const facts = await db.select().from(t.fileFacts).where(eq(t.fileFacts.repoId, repoId));
    const [state] = await db
      .select({ sha: t.repoIndexState.lastIndexedSha, status: t.repoIndexState.status })
      .from(t.repoIndexState)
      .where(eq(t.repoIndexState.repoId, repoId));
    return {
      symbols: symbols.map((s) => `${s.path}:${s.name}`).sort(),
      refs: refs.map((r) => `${r.fromPath}:${r.line}>${r.toSymbol}@${r.declFile}`).sort(),
      edges: edges.map((e) => `${e.fromFile}>${e.toFile}`).sort(),
      ranks: ranks.map((r) => `${r.filePath}=${r.percentile}`).sort(),
      facts: facts.map((f) => `${f.filePath}=${JSON.stringify(f.endpoints)}`).sort(),
      state,
    };
  }

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    deps = {
      repository: new DrizzleRepoIntelRepository(pg.handle.db),
      git: { currentHead: async () => head, diffNameOnly: async () => changed },
      parser: codeParser,
      depgraph: {
        buildEdges: async () => {
          if (graphError) throw graphError;
          return [{ from: 'src/caller.ts', to: 'src/util.ts' }];
        },
      },
      tokenizer: { count: (text) => Math.ceil(text.length / 4) },
    };
  });
  afterAll(async () => {
    await pg?.stop();
  });

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'repo-intel-atomic-'));
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    const name = `atomic-${repoSeq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name, fullName: `acme/${name}`, clonePath: root })
      .returning();
    repoId = repo!.id;
    head = 'sha-1';
    changed = [];
    graphError = null;

    await writeSource('src/util.ts', `export function alpha() { return 1; }\napp.get('/v1', alpha);\n`);
    await writeSource(
      'src/caller.ts',
      `import { alpha } from './util';\nexport function caller() { return alpha(); }\n`,
    );
    await full();

    // The next commit renames the function in both files.
    head = 'sha-2';
    changed = ['src/util.ts', 'src/caller.ts'];
    await writeSource('src/util.ts', `export function beta() { return 1; }\napp.get('/v2', beta);\n`);
    await writeSource(
      'src/caller.ts',
      `import { beta } from './util';\nexport function caller() { return beta(); }\n`,
    );
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const updated = {
    symbols: ['src/caller.ts:caller', 'src/util.ts:beta'],
    refs: expect.arrayContaining(['src/caller.ts:2>beta@src/util.ts']),
    edges: ['src/caller.ts>src/util.ts'],
    ranks: ['src/caller.ts=50', 'src/util.ts=100'],
    facts: ['src/util.ts=["GET /v2"]'],
    state: { sha: 'sha-2', status: 'full' },
  };

  for (const [name, run] of [
    ['full index', full],
    ['incremental refresh', incremental],
  ] as const) {
    it(`${name} replaces every part of the index`, async () => {
      await run();
      expect(await readIndex()).toEqual(updated);
    });

    for (const table of ['references', 'file_rank', 'file_facts']) {
      it(`${name} keeps the previous index when writing ${table} fails`, async () => {
        const before = await readIndex();
        await withFailingWrite(pg.handle.db, table, async () => {
          await expect(run()).rejects.toThrow();
        });
        expect(await readIndex()).toEqual(before);

        // The job retries: the next run must still see the commit as not indexed.
        await run();
        expect(await readIndex()).toEqual(updated);
      });
    }
  }

  it('incremental refresh keeps the old graph and rank when the graph build fails', async () => {
    const before = await readIndex();
    graphError = new Error('cruise crashed');

    await incremental();

    const after = await readIndex();
    expect(after.symbols).toEqual(updated.symbols);
    expect(after.edges).toEqual(before.edges);
    expect(after.ranks).toEqual(before.ranks);
    expect(after.state).toEqual({ sha: 'sha-2', status: 'partial' });
  });

  it('parallel jobs for one repo do not mix their rows', async () => {
    await full();
    const expected = await readIndex();

    await Promise.all(Array.from({ length: 6 }, () => full()));

    expect(await readIndex()).toEqual(expected);
  });
});
