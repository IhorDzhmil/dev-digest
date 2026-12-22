import type { Agent, FindingActionKind, RunEventKind, RunTrace } from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import { actOnFinding as actOnFindingImpl } from './findings.js';
import type { AgentCatalog, ReviewDto, ReviewDtoFinding } from './ports.js';
import { ReviewRunExecutor, type Logger, type RunExecutorDeps } from './run-executor.js';

export interface ReviewDeps extends RunExecutorDeps {
  agents: AgentCatalog;
}

/**
 * Review service (the core). Orchestrates:
 *   diff → assemblePrompt(system + repo-map + diff)
 *        → llm.completeStructured({ schema: Review }) (single-pass)
 *        → groundFindings(...) (citation gate — drops findings off the diff)
 *        → persist reviews + kept findings (+ grounding summary)
 *   while streaming RunEvents over the runBus, and on completion writing
 *   the whole log as ONE RunTrace doc + an agent_runs row.
 *
 * Also: the finding accept/dismiss actions. The bulky run execution lives in
 * run-executor; this class keeps the public method surface.
 */
export class ReviewService {
  private executor: ReviewRunExecutor;

  constructor(private deps: ReviewDeps) {
    this.executor = new ReviewRunExecutor(deps);
  }

  // ===========================================================================
  // Run a review for one or all enabled agents on a PR.
  // ===========================================================================

  /**
   * Resolve which agents to run. `all` → all enabled agents; else a single agent.
   */
  async resolveTargets(
    workspaceId: string,
    opts: { agentId?: string; all?: boolean },
  ): Promise<Agent[]> {
    if (opts.all) return this.deps.agents.listEnabled(workspaceId);
    if (opts.agentId) {
      const agent = await this.deps.agents.getById(workspaceId, opts.agentId);
      if (!agent) throw new NotFoundError('Agent not found');
      return [agent];
    }
    throw new AppError('invalid_run_request', 'Provide agentId or all:true', 400);
  }

  /** Delete a whole review run (one agent's pass) + its findings (cascade). */
  async deleteReview(workspaceId: string, reviewId: string): Promise<boolean> {
    return this.deps.reviews.deleteReview(workspaceId, reviewId);
  }

  /** In-flight runs for a PR (server-side source of truth, survives reload). */
  async activeRuns(workspaceId: string, prId: string) {
    return this.deps.reviews.activeRunsForPull(workspaceId, prId);
  }

  /** All runs for a PR (any status), newest first — the run history (incl. failures). */
  async listRuns(workspaceId: string, prId: string) {
    return this.deps.reviews.listRunsForPull(workspaceId, prId);
  }

  /** Delete one run from the history (+ its trace). */
  async deleteRun(workspaceId: string, runId: string): Promise<boolean> {
    return this.deps.reviews.deleteAgentRun(workspaceId, runId);
  }

  /** Throws NotFoundError unless the run exists in this workspace. */
  async requireRun(workspaceId: string, runId: string): Promise<void> {
    const exists = await this.deps.reviews.runExists(workspaceId, runId);
    if (!exists) throw new NotFoundError('Run not found');
  }

  /**
   * Cancel an in-flight run. Signals a live runner to stop at its next
   * checkpoint AND marks the DB row cancelled + completes the bus immediately —
   * so cancel also works for ORPHANED runs (whose background process died on a
   * server restart) where signalling alone would do nothing.
   */
  async cancelRun(workspaceId: string, runId: string): Promise<void> {
    await this.requireRun(workspaceId, runId);
    this.publish(runId, 'info', 'Cancellation requested — stopping…');
    this.deps.runBus.cancel(runId);
    await this.deps.reviews.cancelRunIfRunning(workspaceId, runId);
    this.deps.runBus.complete(runId);
  }

  /** Reap runs left 'running' by a previous (now-dead) process. Called on boot. */
  async reapStaleRuns(): Promise<number> {
    return this.deps.reviews.reapStaleRunningRuns();
  }

  /**
   * Run a review for each target agent. Each agent gets its own runId
   * (= agent_runs.id) created up-front so the SSE route can be subscribed
   * before/while the run progresses. A partial failure in one agent does not
   * abort the others.
   */
  async runReview(
    workspaceId: string,
    prId: string,
    targets: Agent[],
    logger?: Logger,
  ): Promise<{ runs: { run_id: string; agent_id: string; agent_name: string }[]; reviews: ReviewDto[] }> {
    const pull = await this.deps.reviews.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const repo = await this.deps.reviews.getRepo(workspaceId, pull.repoId);
    if (!repo) throw new NotFoundError('Repo not found');

    // Create the agent_run rows up front so a runId is available IMMEDIATELY —
    // the client persists these in global state and subscribes to the SSE
    // stream. The actual (slow) review runs in the background below.
    // One multi_agent_runs row = one review (this POST); every run links to it.
    const runIds = await this.deps.reviews.startReviewRuns({ workspaceId, prId, agents: targets });
    const jobs = targets.map((agent, i) => ({ agent, runId: runIds[i]! }));
    const runs = jobs.map(({ agent, runId }) => ({
      run_id: runId,
      agent_id: agent.id,
      agent_name: agent.name,
    }));

    // Fire-and-forget: the HTTP response returns now with the runIds; reviews
    // are persisted as each agent finishes and the client refetches on SSE done.
    void this.executor.executeRuns(workspaceId, pull, repo, jobs, logger).catch((err) => {
      logger?.error({ prId, err: (err as Error).message }, 'review: background execution crashed');
    });

    return { runs, reviews: [] };
  }

  private publish(runId: string, kind: RunEventKind, msg: string, data?: unknown) {
    return this.deps.runBus.publish(runId, kind, msg, data);
  }

  // ===========================================================================
  // Finding actions
  // ===========================================================================

  async actOnFinding(
    workspaceId: string,
    findingId: string,
    action: FindingActionKind,
  ): Promise<{ finding: ReviewDtoFinding }> {
    return actOnFindingImpl(this.deps.reviews, workspaceId, findingId, action);
  }

  // ===========================================================================
  // Reads
  // ===========================================================================

  async reviewsForPull(workspaceId: string, prId: string): Promise<ReviewDto[]> {
    const pull = await this.deps.reviews.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const reviews = await this.deps.reviews.reviewsForPull(prId);
    const names = new Map<string, string>();
    for (const { agent_id: agentId } of reviews) {
      if (agentId && !names.has(agentId)) {
        const agent = await this.deps.agents.getById(workspaceId, agentId);
        if (agent) names.set(agentId, agent.name);
      }
    }
    return reviews.map((r) => ({
      ...r,
      agent_name: (r.agent_id && names.get(r.agent_id)) || null,
    }));
  }

  async getRunTrace(workspaceId: string, runId: string): Promise<RunTrace | undefined> {
    return this.deps.reviews.getRunTrace(workspaceId, runId);
  }
}
