import { describe, it, expect, vi } from 'vitest';
import type { Agent, Repo } from '@devdigest/shared';
import { MockGitClient } from '../src/adapters/mocks.js';
import { INDEX_JOB_KIND, type JobQueue } from '../src/modules/_shared/jobs.js';
import type { AgentsRepository } from '../src/modules/agents/ports.js';
import { AgentsService } from '../src/modules/agents/service.js';
import type { RepoRepository } from '../src/modules/repos/ports.js';
import { RepoService } from '../src/modules/repos/service.js';
import type { ReviewDto, ReviewRepository } from '../src/modules/reviews/ports.js';
import { ReviewService, type ReviewDeps } from '../src/modules/reviews/service.js';
import { RunBus } from '../src/platform/sse.js';

/** Use cases run against fakes of their ports: no database, no container. */

/** A fake with only the methods a test needs; any other call fails loudly. */
const fake = <T>(methods: Partial<T>): T => methods as T;

const agent = { id: 'a1', name: 'General', provider: 'openai', model: 'm' } as Agent;

describe('AgentsService', () => {
  it('listModels degrades to [] when the provider key is missing', async () => {
    const service = new AgentsService({
      agents: fake<AgentsRepository>({}),
      llm: async () => {
        throw new Error('OPENAI_API_KEY is not configured');
      },
    });
    expect(await service.listModels('openai')).toEqual([]);
  });

  it('does not touch the skills of an agent from another workspace', async () => {
    const setSkills = vi.fn();
    const service = new AgentsService({
      agents: fake<AgentsRepository>({ getById: async () => undefined, setSkills }),
      llm: vi.fn(),
    });
    expect(await service.setSkills('other', 'a1', [])).toBeUndefined();
    expect(setSkills).not.toHaveBeenCalled();
  });
});

describe('RepoService', () => {
  const repo = { id: 'r1', owner: 'acme', name: 'api' } as Repo;

  it('add returns the existing repo without cloning it again', async () => {
    const jobs = { register: vi.fn(), enqueue: vi.fn() } satisfies JobQueue;
    const service = new RepoService({
      repos: fake<RepoRepository>({ findByFullName: async () => repo }),
      git: new MockGitClient(),
      jobs,
    });
    expect(await service.add('ws', 'u', 'https://github.com/acme/api')).toEqual({
      repo,
      created: false,
    });
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('a clone keeps its result when the index job cannot be enqueued', async () => {
    const updateClonePath = vi.fn(async () => undefined);
    const enqueue = vi.fn(async () => {
      throw new Error('no handler');
    });
    const service = new RepoService({
      repos: fake<RepoRepository>({ updateClonePath, workspaceIdFor: async () => 'ws' }),
      git: new MockGitClient(),
      jobs: { register: vi.fn(), enqueue },
    });
    await service.runCloneJob({ repoId: 'r1', owner: 'acme', name: 'api', url: 'ignored' });
    expect(updateClonePath).toHaveBeenCalledWith('r1', expect.any(String));
    expect(enqueue).toHaveBeenCalledWith('ws', INDEX_JOB_KIND, expect.anything());
  });
});

describe('ReviewService', () => {
  const setup = (reviews: Partial<ReviewRepository>) =>
    new ReviewService({
      reviews: fake<ReviewRepository>(reviews),
      agents: { listEnabled: async () => [agent], getById: async (_ws, id) => (id === 'a1' ? agent : undefined) },
      git: new MockGitClient(),
      llm: vi.fn(),
      repoIntel: fake<ReviewDeps['repoIntel']>({}),
      runBus: new RunBus(),
    });

  it('resolveTargets: all → enabled agents, unknown agent → 404, nothing → 400', async () => {
    const service = setup({});
    expect(await service.resolveTargets('ws', { all: true })).toEqual([agent]);
    await expect(service.resolveTargets('ws', { agentId: 'x' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.resolveTargets('ws', {})).rejects.toMatchObject({ statusCode: 400 });
  });

  it('reviewsForPull adds agent names, null for a deleted agent', async () => {
    const review = (id: string, agent_id: string | null) => ({ id, agent_id }) as ReviewDto;
    const service = setup({
      getPull: async () => ({ id: 'p1' }) as never,
      reviewsForPull: async () => [review('1', 'a1'), review('2', 'gone'), review('3', null)],
    });
    const names = (await service.reviewsForPull('ws', 'p1')).map((r) => r.agent_name);
    expect(names).toEqual(['General', null, null]);
  });

  it('a finding from another workspace is a 404', async () => {
    const service = setup({ decideFinding: async () => undefined });
    await expect(service.actOnFinding('ws', 'f1', 'accept')).rejects.toMatchObject({ statusCode: 404 });
  });
});
