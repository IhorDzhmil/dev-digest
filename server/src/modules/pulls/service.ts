import type {
  GitHubClient,
  PrCommentInput,
  PrDetail,
  PrMeta,
  PrReviewComment,
} from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { PinoLike } from '../../platform/run-logger.js';
import type { PullRepo, PullsRepository, StoredPull } from './ports.js';
import { deriveReviewStatus } from './status.js';

type Log = Pick<PinoLike, 'warn'>;

export interface PullsDeps {
  pulls: PullsRepository;
  /** Throws when no token is configured. */
  github: () => Promise<GitHubClient>;
  now: () => Date;
}

/** Each backfill is a detail fetch, so only a few are done per list request. */
const BACKFILL_LIMIT = 10;

/**
 * F1 — pull requests: import from GitHub (list + per-PR detail) and inline
 * comments. Local-first: without a token or network, reads serve what was
 * imported earlier. Never triggers a review.
 */
export class PullsService {
  constructor(private deps: PullsDeps) {}

  /** PRs of a repo, synced from GitHub when it is reachable. */
  async list(workspaceId: string, repoId: string, log: Log): Promise<PrMeta[]> {
    const { pulls } = this.deps;
    const repo = await this.requireRepo(workspaceId, repoId);

    const gh = await this.githubOrNull(
      log,
      'GitHub client unavailable (no token / offline); serving persisted PRs',
    );
    if (gh) {
      try {
        await pulls.importPulls(workspaceId, repo.id, await gh.listPullRequests(refOf(repo)));
      } catch (err) {
        log.warn({ err }, 'GitHub PR sync skipped (no token / offline); serving persisted PRs');
      }
    }

    let stored = await pulls.listPulls(workspaceId, repo.id);
    if (gh) stored = await this.backfillDiffStats(workspaceId, repo, stored, gh, log);

    const prIds = stored.map((p) => p.id);
    const scores = await pulls.latestScores(workspaceId, prIds);
    const runStats = await pulls.runStats(workspaceId, prIds);
    const now = this.deps.now().getTime();

    return stored.map((p) => ({
      ...toPrFields(p),
      status: deriveReviewStatus({
        ghStatus: p.status,
        lastReviewedSha: p.lastReviewedSha,
        headSha: p.headSha,
        updatedAt: p.updatedAt,
        now,
      }),
      score: scores.get(p.id) ?? null,
      cost_usd: runStats.get(p.id)?.costUsd ?? null,
      findings_counts: runStats.get(p.id)?.latestCounts ?? null,
      latest_run_ids: runStats.get(p.id)?.latestRunIds ?? null,
    }));
  }

  /** Manual refresh of the PR list. Unlike `list`, it fails when GitHub is unavailable. */
  async poll(workspaceId: string, repoId: string): Promise<{ synced: number }> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const gh = await this.deps.github();
    const found = await gh.listPullRequests(refOf(repo));
    await this.deps.pulls.importPulls(workspaceId, repo.id, found);
    await this.deps.pulls.markPolled(workspaceId, repo.id, this.deps.now());
    return { synced: found.length };
  }

  /** Full PR detail, refreshed from GitHub when it is reachable. */
  async detail(workspaceId: string, prId: string, log: Log): Promise<PrDetail> {
    const { pull, repo } = await this.requirePull(workspaceId, prId);
    let detail: PrDetail;
    try {
      const gh = await this.deps.github();
      detail = await gh.getPullRequest(refOf(repo), pull.number);
    } catch (err) {
      log.warn(
        { err },
        'GitHub PR detail refresh skipped (no token / offline); serving persisted detail',
      );
      return this.storedDetail(workspaceId, pull);
    }
    // Outside the try: a failed save is an error, not "offline".
    const saved = await this.deps.pulls.replaceDetail(workspaceId, pull.id, detail);
    if (!saved) throw new NotFoundError('Pull request not found');
    return { ...detail, id: pull.id };
  }

  // ---- Inline review comments (Files changed tab) -------------------------
  // Proxied live to GitHub (no local persistence), which keeps the tab in
  // lock-step with GitHub and avoids a stale local mirror.

  async listComments(workspaceId: string, prId: string, log: Log): Promise<PrReviewComment[]> {
    const { pull, repo } = await this.requirePull(workspaceId, prId);
    const gh = await this.githubOrNull(log, 'GitHub client unavailable; serving no PR comments');
    if (!gh) return [];
    try {
      return await gh.listReviewComments(refOf(repo), pull.number);
    } catch (err) {
      log.warn({ err }, 'GitHub review-comments fetch skipped (offline / error)');
      return [];
    }
  }

  async createComment(
    workspaceId: string,
    prId: string,
    input: PrCommentInput,
  ): Promise<PrReviewComment> {
    const { pull, repo } = await this.requirePull(workspaceId, prId);
    let gh: GitHubClient;
    try {
      gh = await this.deps.github();
    } catch {
      throw new AppError('github_unavailable', 'Connect a GitHub token to post comments.', 400);
    }
    try {
      return await gh.createReviewComment(refOf(repo), pull.number, {
        commitId: pull.headSha,
        path: input.path,
        line: input.line,
        ...(input.side ? { side: input.side } : {}),
        body: input.body,
        ...(input.in_reply_to != null ? { inReplyTo: input.in_reply_to } : {}),
      });
    } catch (err) {
      // GitHub rejects comments on lines outside the diff / on closed PRs (422).
      const msg = err instanceof Error ? err.message : 'Failed to post the comment to GitHub.';
      throw new AppError('github_comment_failed', msg, 400, { cause: String(err) });
    }
  }

  // ---- internals ------------------------------------------------------------

  private async requireRepo(workspaceId: string, repoId: string): Promise<PullRepo> {
    const repo = await this.deps.pulls.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }

  private async requirePull(workspaceId: string, prId: string) {
    const pull = await this.deps.pulls.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    return { pull, repo: await this.requireRepo(workspaceId, pull.repoId) };
  }

  private async githubOrNull(log: Log, reason: string): Promise<GitHubClient | null> {
    try {
      return await this.deps.github();
    } catch (err) {
      log.warn({ err }, reason);
      return null;
    }
  }

  /**
   * Diff stats aren't on GitHub's PR-list payload, so freshly-imported PRs land
   * with zeroed size/diff. Fill them from the detail endpoint so the list shows
   * real S/M/L + ± counts; later refetches chip away at the remainder.
   */
  private async backfillDiffStats(
    workspaceId: string,
    repo: PullRepo,
    stored: StoredPull[],
    gh: GitHubClient,
    log: Log,
  ): Promise<StoredPull[]> {
    const missing = stored
      .filter((p) => p.additions === 0 && p.deletions === 0 && p.filesCount === 0)
      .slice(0, BACKFILL_LIMIT);
    const filled = new Map<string, StoredPull>();
    for (const p of missing) {
      try {
        const detail = await gh.getPullRequest(refOf(repo), p.number);
        const stats = {
          additions: detail.additions,
          deletions: detail.deletions,
          filesCount: detail.files_count,
        };
        await this.deps.pulls.saveDiffStats(workspaceId, p.id, stats);
        filled.set(p.id, { ...p, ...stats });
      } catch (err) {
        log.warn({ err, number: p.number }, 'PR diff-stat backfill skipped');
      }
    }
    return stored.map((p) => filled.get(p.id) ?? p);
  }

  private async storedDetail(workspaceId: string, pull: StoredPull): Promise<PrDetail> {
    const { files, commits } = await this.deps.pulls.getFilesAndCommits(workspaceId, pull.id);
    return {
      ...toPrFields(pull),
      status: pull.status as PrDetail['status'],
      body: pull.body,
      files,
      commits,
    };
  }
}

const refOf = (repo: PullRepo) => ({ owner: repo.owner, name: repo.name });

/** Fields that the PR list and the PR detail share. */
function toPrFields(p: StoredPull) {
  return {
    id: p.id,
    number: p.number,
    title: p.title,
    author: p.author,
    branch: p.branch,
    base: p.base,
    head_sha: p.headSha,
    additions: p.additions,
    deletions: p.deletions,
    files_count: p.filesCount,
    opened_at: p.openedAt?.toISOString() ?? null,
    updated_at: p.updatedAt?.toISOString() ?? null,
  };
}
