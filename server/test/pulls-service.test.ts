import { describe, it, expect, vi } from 'vitest';
import type { GitHubClient } from '@devdigest/shared';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import type { PullsRepository, StoredPull } from '../src/modules/pulls/ports.js';
import { PullsService } from '../src/modules/pulls/service.js';

const NOW = new Date('2026-06-02T00:00:00Z');
const log = { warn: () => undefined };

const pull = (over: Partial<StoredPull> = {}): StoredPull => ({
  id: 'pr-1',
  repoId: 'repo-1',
  number: 482,
  title: 'T',
  author: 'a',
  branch: 'b',
  base: 'main',
  headSha: 'sha1',
  lastReviewedSha: null,
  additions: 1,
  deletions: 1,
  filesCount: 1,
  status: 'open',
  body: 'stored body',
  openedAt: null,
  updatedAt: NOW,
  ...over,
});

function setup(opts: { pulls?: StoredPull[]; github?: () => Promise<GitHubClient> } = {}) {
  const stored = opts.pulls ?? [pull()];
  const repo = {
    getRepo: vi.fn(async () => ({ id: 'repo-1', owner: 'acme', name: 'api' })),
    getPull: vi.fn(async (_ws, id) => stored.find((p) => p.id === id)),
    listPulls: vi.fn(async () => stored),
    getFilesAndCommits: vi.fn(async () => ({
      files: [{ path: 'stored.ts', additions: 1, deletions: 0, patch: null }],
      commits: [],
    })),
    latestScores: vi.fn(async () => new Map()),
    runStats: vi.fn(async () => new Map()),
    importPulls: vi.fn(async () => undefined),
    saveDiffStats: vi.fn(async () => undefined),
    replaceDetail: vi.fn(async () => true),
    markPolled: vi.fn(async () => undefined),
  } satisfies PullsRepository;
  const service = new PullsService({
    pulls: repo,
    github: opts.github ?? (async () => new MockGitHubClient()),
    now: () => NOW,
  });
  return { repo, service };
}

const noToken = async (): Promise<GitHubClient> => {
  throw new Error('GITHUB_TOKEN is not configured');
};

describe('PullsService', () => {
  it('list serves stored PRs when GitHub is unavailable', async () => {
    const { repo, service } = setup({ github: noToken });
    const list = await service.list('ws', 'repo-1', log);
    expect(list.map((p) => [p.id, p.status])).toEqual([['pr-1', 'needs_review']]);
    expect(repo.importPulls).not.toHaveBeenCalled();
  });

  it('list fills missing diff stats, at most 10 per request', async () => {
    const empty = Array.from({ length: 12 }, (_, i) =>
      pull({ id: `pr-${i}`, additions: 0, deletions: 0, filesCount: 0 }),
    );
    const { repo, service } = setup({ pulls: empty });
    const list = await service.list('ws', 'repo-1', log);
    expect(repo.saveDiffStats).toHaveBeenCalledTimes(10);
    expect(list.filter((p) => p.additions === 247)).toHaveLength(10);
  });

  it('detail saves the fresh GitHub data and returns it under the local id', async () => {
    const { repo, service } = setup();
    const detail = await service.detail('ws', 'pr-1', log);
    expect(detail).toMatchObject({ id: 'pr-1', body: 'Add rate limiting. Closes #471.' });
    expect(repo.replaceDetail).toHaveBeenCalledWith('ws', 'pr-1', expect.anything());
  });

  it('detail falls back to the stored data without GitHub', async () => {
    const { service } = setup({ github: noToken });
    expect(await service.detail('ws', 'pr-1', log)).toMatchObject({
      id: 'pr-1',
      body: 'stored body',
      files: [{ path: 'stored.ts' }],
    });
  });

  it('poll fails without GitHub and records nothing', async () => {
    const { repo, service } = setup({ github: noToken });
    await expect(service.poll('ws', 'repo-1')).rejects.toThrow('GITHUB_TOKEN');
    expect(repo.markPolled).not.toHaveBeenCalled();
  });

  it('comments: reading degrades to an empty list, posting is an error', async () => {
    const { service } = setup({ github: noToken });
    expect(await service.listComments('ws', 'pr-1', log)).toEqual([]);
    await expect(
      service.createComment('ws', 'pr-1', { path: 'a.ts', line: 1, body: 'x' }),
    ).rejects.toMatchObject({ code: 'github_unavailable', statusCode: 400 });
  });

  it('an unknown PR is a 404', async () => {
    const { service } = setup();
    await expect(service.detail('ws', 'nope', log)).rejects.toMatchObject({ statusCode: 404 });
  });
});
