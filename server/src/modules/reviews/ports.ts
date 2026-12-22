import type { Agent, Finding, RunSummary, RunTrace } from '@devdigest/shared';

// ---- Data -------------------------------------------------------------------

/** What a review needs to know about the pull request. */
export interface ReviewPull {
  id: string;
  repoId: string;
  number: number;
  title: string;
  author: string;
  base: string;
  headSha: string;
  body: string | null;
}

export interface ReviewRepoRef {
  owner: string;
  name: string;
}

export interface ReviewDtoFinding extends Finding {
  review_id: string;
  accepted_at: string | null;
  dismissed_at: string | null;
}

export interface ReviewDto {
  id: string;
  pr_id: string;
  agent_id: string | null;
  run_id: string | null;
  agent_name?: string | null;
  kind: 'summary' | 'review';
  verdict: string | null;
  summary: string | null;
  score: number | null;
  model: string | null;
  grounding?: string | null;
  created_at: string;
  findings: ReviewDtoFinding[];
}

export interface ActiveRun {
  run_id: string;
  agent_id: string | null;
  agent_name: string | null;
  ran_at: string | null;
}

export interface InsertReview {
  workspaceId: string;
  prId: string;
  agentId: string | null;
  runId: string | null;
  kind: 'summary' | 'review';
  verdict: string | null;
  summary: string | null;
  score: number | null;
  model: string | null;
}

/** Final state of a run, written once when it ends. */
export interface RunCompletion {
  status: 'done' | 'failed' | 'cancelled';
  durationMs: number;
  tokensIn: number;
  tokensOut: number;
  findingsCount: number;
  grounding: string;
  /** Review score (0-100); null on failed/cancelled runs. */
  score?: number | null;
  /** Findings that tripped the agent's gate; 0 on failed/cancelled runs. */
  blockers?: number | null;
  /** Failure reason (status='failed') / cancellation note. Null clears it. */
  error?: string | null;
  /** Total LLM cost in USD; null when unknown (failed/cancelled runs). */
  costUsd?: number | null;
  /** Kept findings per severity; null on failed/cancelled runs. */
  criticalCount?: number | null;
  warningCount?: number | null;
  suggestionCount?: number | null;
}

// ---- Ports --------------------------------------------------------------------

/** Methods that take only a `prId` expect the caller to have checked its workspace. */
export interface ReviewRepository {
  getPull(workspaceId: string, prId: string): Promise<ReviewPull | undefined>;
  getRepo(workspaceId: string, repoId: string): Promise<ReviewRepoRef | undefined>;
  /** Patches stored with the PR, to rebuild a diff without a clone. */
  getPatches(prId: string): Promise<{ path: string; patch: string | null }[]>;

  /** Reviews for a PR (newest first), each with its findings. */
  reviewsForPull(prId: string): Promise<ReviewDto[]>;
  deleteReview(workspaceId: string, reviewId: string): Promise<boolean>;
  /** Accepting clears an earlier dismissal and vice versa. Undefined when not found. */
  decideFinding(
    workspaceId: string,
    findingId: string,
    decision: 'accept' | 'dismiss',
    at: Date,
  ): Promise<ReviewDtoFinding | undefined>;

  activeRunsForPull(workspaceId: string, prId: string): Promise<ActiveRun[]>;
  /** All runs for a PR (any status), newest first. */
  listRunsForPull(workspaceId: string, prId: string): Promise<RunSummary[]>;
  /** Delete a run with its trace and the review it produced. */
  deleteAgentRun(workspaceId: string, runId: string): Promise<boolean>;
  runExists(workspaceId: string, runId: string): Promise<boolean>;
  /** No-op (false) if the run already finished. */
  cancelRunIfRunning(workspaceId: string, runId: string): Promise<boolean>;
  /** Mark every `running` run as failed; returns how many there were. */
  reapStaleRunningRuns(): Promise<number>;

  /**
   * Start one review: the batch and a `running` run per agent, all or nothing.
   * Returns the run ids in the order of `agents`.
   */
  startReviewRuns(values: {
    workspaceId: string;
    prId: string;
    agents: { id: string; provider: string; model: string }[];
  }): Promise<string[]>;
  completeAgentRun(runId: string, values: RunCompletion): Promise<void>;
  /**
   * Save a finished review, all or nothing: the review, its findings, the
   * reviewed commit on the PR and the run's final state.
   */
  saveCompletedReview(values: {
    review: InsertReview;
    findings: Finding[];
    reviewedSha: string;
    runId: string;
    completion: RunCompletion;
  }): Promise<ReviewDto>;

  /** Persist the WHOLE run log as ONE document. */
  saveRunTrace(runId: string, trace: RunTrace): Promise<void>;
  getRunTrace(workspaceId: string, runId: string): Promise<RunTrace | undefined>;
}

/** The agents a review can run (implemented by the agents module). */
export interface AgentCatalog {
  listEnabled(workspaceId: string): Promise<Agent[]>;
  getById(workspaceId: string, id: string): Promise<Agent | undefined>;
}

/** Codebase context for the prompt (implemented by repo-intel). */
export interface RepoContext {
  getCallerSignatures(
    repoId: string,
    changedFiles: string[],
    limit?: number,
  ): Promise<{ file: string; symbol: string; signature: string }[]>;
  getRepoMap(
    repoId: string,
  ): Promise<{ text: string; tokens: number; cached: boolean; degraded?: boolean }>;
  getFileRank(repoId: string, paths: string[]): Promise<{ percentile: number }[]>;
}

/** The skills an agent brings to a review (implemented by the skills module). */
export interface AgentSkillsSource {
  /** Linked AND enabled skills, in the order the user chose. */
  enabledForAgent(
    workspaceId: string,
    agentId: string,
  ): Promise<{ name: string; description: string; body: string }[]>;
}
