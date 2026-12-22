import type { Db } from '../../db/client.js';
import type { Finding, Intent, RunSummary, RunTrace } from '@devdigest/shared';
import type {
  ActiveRun,
  InsertReview,
  ReviewDto,
  ReviewDtoFinding,
  ReviewPull,
  ReviewRepoRef,
  ReviewRepository,
  RunCompletion,
} from './ports.js';
import * as reviewRepo from './repository/review.repo.js';
import * as runRepo from './repository/run.repo.js';
import * as pullRepo from './repository/pull.repo.js';

/**
 * A2 — review data-access. The ONLY layer touching the DB for the review
 * domain. Owns `reviews`, `findings`, `pr_intent`, and persists the
 * observability rows `agent_runs` + `run_traces` (one trace doc per run).
 * Workspace scoping is enforced via the PR (which carries workspace_id).
 *
 * The query implementations are colocated, split by aggregate, under
 * `./repository/` (review+findings, agent runs, pull/intent). This class
 * composes them so its public API stays identical.
 */

export class DrizzleReviewRepository implements ReviewRepository {
  constructor(private db: Db) {}

  // ---- PR lookup (workspace-scoped) --------------------------------------

  getPull(workspaceId: string, prId: string): Promise<ReviewPull | undefined> {
    return pullRepo.getPull(this.db, workspaceId, prId);
  }

  getRepo(workspaceId: string, repoId: string): Promise<ReviewRepoRef | undefined> {
    return pullRepo.getRepo(this.db, workspaceId, repoId);
  }

  getPatches(prId: string): Promise<{ path: string; patch: string | null }[]> {
    return pullRepo.getPatches(this.db, prId);
  }

  // ---- reviews + findings -------------------------------------------------

  /** Reviews for a PR (newest first), each with its findings. */
  reviewsForPull(prId: string): Promise<ReviewDto[]> {
    return reviewRepo.reviewsForPull(this.db, prId);
  }

  /** In-flight runs for a PR (status='running') — the server-side source of
   *  truth for "which agents are running now". Joined with the agent name. */
  activeRunsForPull(
    workspaceId: string,
    prId: string,
  ): Promise<ActiveRun[]> {
    return runRepo.activeRunsForPull(this.db, workspaceId, prId);
  }

  /** All runs for a PR (any status), newest first — the PR run history. */
  listRunsForPull(workspaceId: string, prId: string): Promise<RunSummary[]> {
    return runRepo.listRunsForPull(this.db, workspaceId, prId);
  }

  /** Delete one agent run (+ its trace via FK cascade). Workspace-scoped. */
  deleteAgentRun(workspaceId: string, runId: string): Promise<boolean> {
    return runRepo.deleteAgentRun(this.db, workspaceId, runId);
  }

  runExists(workspaceId: string, runId: string): Promise<boolean> {
    return runRepo.runExists(this.db, workspaceId, runId);
  }

  /** Mark a still-running run as cancelled (no-op if it already finished). */
  cancelRunIfRunning(workspaceId: string, runId: string): Promise<boolean> {
    return runRepo.cancelRunIfRunning(this.db, workspaceId, runId);
  }

  /** On boot: any run still 'running' is orphaned (its process died / restarted),
   *  so mark it failed. Prevents permanently stuck "running" runs in the UI. */
  reapStaleRunningRuns(): Promise<number> {
    return runRepo.reapStaleRunningRuns(this.db);
  }

  /** Delete a whole review (one agent's run) + its findings (cascade), scoped
   *  to the workspace. Returns false if not found in the workspace. */
  deleteReview(workspaceId: string, reviewId: string): Promise<boolean> {
    return reviewRepo.deleteReview(this.db, workspaceId, reviewId);
  }

  // ---- finding actions ----------------------------------------------------

  decideFinding(
    workspaceId: string,
    findingId: string,
    decision: 'accept' | 'dismiss',
    at: Date,
  ): Promise<ReviewDtoFinding | undefined> {
    return reviewRepo.decideFinding(this.db, workspaceId, findingId, decision, at);
  }

  // ---- intent -------------------------------------------------------------

  upsertIntent(prId: string, intent: Intent): Promise<void> {
    return pullRepo.upsertIntent(this.db, prId, intent);
  }

  getIntent(prId: string): Promise<Intent | undefined> {
    return pullRepo.getIntent(this.db, prId);
  }

  // ---- observability: agent_runs + run_traces ----------------------------

  /** Start one review: the batch row and a `running` row per agent, all or nothing. */
  startReviewRuns(values: {
    workspaceId: string;
    prId: string;
    agents: { id: string; provider: string; model: string }[];
  }): Promise<string[]> {
    return runRepo.startReviewRuns(this.db, values);
  }

  completeAgentRun(runId: string, values: RunCompletion): Promise<void> {
    return runRepo.completeAgentRun(this.db, runId, values);
  }

  /**
   * Save a finished review in one transaction: the review, its findings, the
   * reviewed commit on the PR and the run's final state.
   */
  saveCompletedReview(values: {
    review: InsertReview;
    findings: Finding[];
    reviewedSha: string;
    runId: string;
    completion: RunCompletion;
  }): Promise<ReviewDto> {
    return this.db.transaction(async (tx) => {
      const review = await reviewRepo.insertReview(tx, values.review);
      const findings = await reviewRepo.insertFindings(tx, review.id, values.findings);
      await pullRepo.markReviewed(tx, values.review.prId, values.reviewedSha);
      await runRepo.completeAgentRun(tx, values.runId, values.completion);
      return reviewRepo.reviewToDto(review, findings);
    });
  }

  /** Persist the WHOLE run log as ONE document. PK = runId → agent_runs. */
  saveRunTrace(runId: string, trace: RunTrace): Promise<void> {
    return runRepo.saveRunTrace(this.db, runId, trace);
  }

  getRunTrace(workspaceId: string, runId: string): Promise<RunTrace | undefined> {
    return runRepo.getRunTrace(this.db, workspaceId, runId);
  }
}
