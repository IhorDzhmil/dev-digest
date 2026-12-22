/**
 * Manual resync — `RepoIntelService.resyncRepo`.
 *
 * Resync = fetch latest from origin (advance the clone), THEN delegate to the
 * incremental indexer. These tests assert the WIRING:
 *   - git.sync is called with the repo's `default_branch` before indexing
 *     (a resync, never a re-clone),
 *   - it degrades (never throws) when there's no clone or the fetch fails.
 *
 * The incremental slice itself is covered by indexer-pipeline.test.ts, so the
 * happy path here takes the cheap `sha_unchanged` branch — it exercises the
 * sync→delegate handoff without re-running the parse.
 */
import { describe, it, expect, vi } from 'vitest';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { MockGitClient } from '../src/adapters/mocks.js';
import { INDEXER_VERSION, RESYNC_JOB_KIND } from '../src/modules/repo-intel/constants.js';
import type { RepoIntelRepository } from '../src/modules/repo-intel/ports.js';
import type { IndexState } from '../src/modules/repo-intel/types.js';
import { codeParser } from '../src/platform/container.js';
import type { JobQueue } from '../src/modules/_shared/jobs.js';

interface Basics {
  id: string;
  owner: string;
  name: string;
  defaultBranch: string;
  clonePath: string | null;
}

/** Build a service with a stubbed repository (no DB) + a MockGitClient. */
function makeService(opts: { basics: Basics | null; state?: IndexState | null; git: MockGitClient; jobs?: JobQueue }) {
  let state = opts.state ?? null;
  const touched = { n: 0 };
  const repo = {
    getRepoBasics: async () => opts.basics,
    tryGetIndexState: async () => state,
    touchIndexState: async () => {
      touched.n += 1;
      if (state) state = { ...state, updatedAt: new Date() };
    },
  } as unknown as RepoIntelRepository;

  const service = new RepoIntelService({
    repository: repo,
    git: opts.git,
    codeIndex: { symbols: async () => [], references: async () => [] },
    parser: codeParser,
    depgraph: { buildEdges: async () => [] },
    tokenizer: { count: (text: string) => Math.ceil(text.length / 4) },
    jobs: opts.jobs ?? { register: () => {}, enqueue: async () => ({ id: 'job-1' }) },
    enabled: true,
  });
  return { service, touched };
}

function stateAt(sha: string): IndexState {
  return {
    repoId: 'r1',
    status: 'full',
    filesIndexed: 3,
    filesSkipped: 0,
    durationMs: 1,
    lastIndexedSha: sha,
    indexerVersion: INDEXER_VERSION,
    updatedAt: new Date(),
  };
}

describe('RepoIntelService.resyncRepo', () => {
  it('fetches the default branch, then delegates to the incremental indexer', async () => {
    const git = new MockGitClient({ head: 'sha-1', syncedHead: 'sha-1' });
    const { service, touched } = makeService({
      basics: { id: 'r1', owner: 'acme', name: 'app', defaultBranch: 'develop', clonePath: '/mock/clone' },
      state: stateAt('sha-1'),
      git,
    });

    const result = await service.resyncRepo('r1');

    // Resync advanced the clone against the repo's own default branch…
    expect(git.syncs).toHaveLength(1);
    expect(git.syncs[0]!.branch).toBe('develop');
    // …and the incremental pass ran (sha unchanged → touched, no error).
    expect(result.reason).toBe('sha_unchanged');
    expect(touched.n).toBe(1);
  });

  it('degrades to no_clone WITHOUT fetching when the repo is not cloned', async () => {
    const git = new MockGitClient({});
    const { service } = makeService({
      basics: { id: 'r1', owner: 'acme', name: 'app', defaultBranch: 'main', clonePath: null },
      git,
    });

    const result = await service.resyncRepo('r1');

    expect(result.status).toBe('degraded');
    expect(result.reason).toBe('no_clone');
    expect(git.syncs).toHaveLength(0);
  });

  it('degrades to sync_failed (never throws) when the fetch errors', async () => {
    const git = new MockGitClient({});
    git.sync = async () => {
      throw new Error('network down');
    };
    const { service } = makeService({
      basics: { id: 'r1', owner: 'acme', name: 'app', defaultBranch: 'main', clonePath: '/mock/clone' },
      git,
    });

    const result = await service.resyncRepo('r1');

    expect(result.status).toBe('degraded');
    expect(result.reason).toMatch(/^sync_failed:/);
  });
});

describe('RepoIntelService.requestResync', () => {
  it('queues a resync job for the repo and returns its id', async () => {
    const enqueue = vi.fn(async () => ({ id: 'job-7' }));
    const { service } = makeService({
      basics: null,
      git: new MockGitClient({}),
      jobs: { register: () => {}, enqueue },
    });
    expect(await service.requestResync('ws', 'r1')).toBe('job-7');
    expect(enqueue).toHaveBeenCalledWith('ws', RESYNC_JOB_KIND, { repoId: 'r1' });
  });

  it('returns null (never throws) when the job cannot be queued', async () => {
    const enqueue = async () => {
      throw new Error('no handler');
    };
    const { service } = makeService({
      basics: null,
      git: new MockGitClient({}),
      jobs: { register: () => {}, enqueue },
    });
    expect(await service.requestResync('ws', 'r1')).toBeNull();
  });
});
