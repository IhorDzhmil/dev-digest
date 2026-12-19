import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { PrCommit, PrDetail, PrFile, PrMeta } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  DiffStats,
  PullRepo,
  PullRunStats,
  PullsRepository,
  StoredPull,
} from './ports.js';

const pullColumns = {
  id: t.pullRequests.id,
  repoId: t.pullRequests.repoId,
  number: t.pullRequests.number,
  title: t.pullRequests.title,
  author: t.pullRequests.author,
  branch: t.pullRequests.branch,
  base: t.pullRequests.base,
  headSha: t.pullRequests.headSha,
  lastReviewedSha: t.pullRequests.lastReviewedSha,
  additions: t.pullRequests.additions,
  deletions: t.pullRequests.deletions,
  filesCount: t.pullRequests.filesCount,
  status: t.pullRequests.status,
  body: t.pullRequests.body,
  openedAt: t.pullRequests.openedAt,
  updatedAt: t.pullRequests.updatedAt,
};

const toDate = (iso: string | null | undefined): Date | null => (iso ? new Date(iso) : null);

const ownPull = (workspaceId: string, prId: string) =>
  and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId));

export class DrizzlePullsRepository implements PullsRepository {
  constructor(private db: Db) {}

  // ---- reads ---------------------------------------------------------------

  async getRepo(workspaceId: string, repoId: string): Promise<PullRepo | undefined> {
    const [repo] = await this.db
      .select({ id: t.repos.id, owner: t.repos.owner, name: t.repos.name })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return repo;
  }

  async getPull(workspaceId: string, prId: string): Promise<StoredPull | undefined> {
    const [pull] = await this.db
      .select(pullColumns)
      .from(t.pullRequests)
      .where(ownPull(workspaceId, prId));
    return pull;
  }

  async listPulls(workspaceId: string, repoId: string): Promise<StoredPull[]> {
    return this.db
      .select(pullColumns)
      .from(t.pullRequests)
      .where(
        and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.repoId, repoId)),
      );
  }

  async getFilesAndCommits(
    workspaceId: string,
    prId: string,
  ): Promise<{ files: PrFile[]; commits: PrCommit[] }> {
    const files = await this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
        patch: t.prFiles.patch,
      })
      .from(t.prFiles)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prFiles.prId))
      .where(ownPull(workspaceId, prId));
    const commits = await this.db
      .select({
        sha: t.prCommits.sha,
        message: t.prCommits.message,
        author: t.prCommits.author,
        committedAt: t.prCommits.committedAt,
      })
      .from(t.prCommits)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prCommits.prId))
      .where(ownPull(workspaceId, prId));
    return {
      files,
      commits: commits.map((c) => ({
        sha: c.sha,
        message: c.message,
        author: c.author,
        committed_at: c.committedAt?.toISOString() ?? null,
      })),
    };
  }

  async latestScores(workspaceId: string, prIds: string[]): Promise<Map<string, number | null>> {
    const scores = new Map<string, number | null>();
    if (prIds.length === 0) return scores;
    const rows = await this.db
      .select({ prId: t.reviews.prId, score: t.reviews.score })
      .from(t.reviews)
      .where(
        and(
          eq(t.reviews.workspaceId, workspaceId),
          inArray(t.reviews.prId, prIds),
          eq(t.reviews.kind, 'review'),
        ),
      )
      .orderBy(desc(t.reviews.createdAt));
    // Rows are newest-first → first seen per PR is the latest review.
    for (const r of rows) if (!scores.has(r.prId)) scores.set(r.prId, r.score);
    return scores;
  }

  /**
   * Cost sums ALL done runs of the PR (every batch, legacy runs without
   * multi_run_id included). Findings counters + run ids cover only the LATEST
   * batch (newest multi_agent_runs row, even if still running), via a filtered join.
   */
  async runStats(workspaceId: string, prIds: string[]): Promise<Map<string, PullRunStats>> {
    const stats = new Map<string, PullRunStats>();
    if (prIds.length === 0) return stats;
    const latest = this.db
      .selectDistinctOn([t.multiAgentRuns.prId], {
        id: t.multiAgentRuns.id,
        prId: t.multiAgentRuns.prId,
      })
      .from(t.multiAgentRuns)
      .where(
        and(eq(t.multiAgentRuns.workspaceId, workspaceId), inArray(t.multiAgentRuns.prId, prIds)),
      )
      .orderBy(t.multiAgentRuns.prId, desc(t.multiAgentRuns.ranAt))
      .as('latest');
    const inLatest = sql`${t.agentRuns.multiRunId} = ${latest.id}`;
    const rows = await this.db
      .select({
        prId: t.agentRuns.prId,
        // sum(double precision) is double precision → a JS number (null if all NULL)
        costUsd: sql<number | null>`sum(${t.agentRuns.costUsd})`,
        // sum(integer) is bigint (string from the driver) → Number() below
        critical: sql<string | number | null>`sum(${t.agentRuns.criticalCount}) filter (where ${inLatest})`,
        warning: sql<string | number | null>`sum(${t.agentRuns.warningCount}) filter (where ${inLatest})`,
        suggestion: sql<string | number | null>`sum(${t.agentRuns.suggestionCount}) filter (where ${inLatest})`,
        runIds: sql<string[] | null>`array_agg(${t.agentRuns.id}) filter (where ${inLatest})`,
      })
      .from(t.agentRuns)
      .leftJoin(latest, eq(latest.prId, t.agentRuns.prId))
      .where(
        and(
          eq(t.agentRuns.workspaceId, workspaceId),
          inArray(t.agentRuns.prId, prIds),
          eq(t.agentRuns.status, 'done'),
        ),
      )
      .groupBy(t.agentRuns.prId);
    for (const row of rows) {
      if (row.prId === null) continue;
      const hasCounts = row.critical !== null || row.warning !== null || row.suggestion !== null;
      stats.set(row.prId, {
        costUsd: row.costUsd === null ? null : Number(row.costUsd),
        latestCounts: hasCounts
          ? {
              CRITICAL: Number(row.critical ?? 0),
              WARNING: Number(row.warning ?? 0),
              SUGGESTION: Number(row.suggestion ?? 0),
            }
          : null,
        latestRunIds: row.runIds && row.runIds.length > 0 ? row.runIds : null,
      });
    }
    return stats;
  }

  // ---- writes --------------------------------------------------------------

  async importPulls(workspaceId: string, repoId: string, pulls: PrMeta[]): Promise<void> {
    for (const pr of pulls) {
      await this.db
        .insert(t.pullRequests)
        .values({
          workspaceId,
          repoId,
          number: pr.number,
          title: pr.title,
          author: pr.author,
          branch: pr.branch,
          base: pr.base,
          headSha: pr.head_sha,
          additions: pr.additions,
          deletions: pr.deletions,
          filesCount: pr.files_count,
          status: pr.status,
          openedAt: toDate(pr.opened_at),
          updatedAt: toDate(pr.updated_at),
        })
        .onConflictDoUpdate({
          target: [t.pullRequests.repoId, t.pullRequests.number],
          set: {
            title: pr.title,
            headSha: pr.head_sha,
            status: pr.status,
            updatedAt: toDate(pr.updated_at),
          },
        });
    }
  }

  async saveDiffStats(workspaceId: string, prId: string, stats: DiffStats): Promise<void> {
    await this.db
      .update(t.pullRequests)
      .set({
        additions: stats.additions,
        deletions: stats.deletions,
        filesCount: stats.filesCount,
      })
      .where(ownPull(workspaceId, prId));
  }

  async replaceDetail(workspaceId: string, prId: string, detail: PrDetail): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // The lock makes concurrent refreshes wait for each other; otherwise both
      // would delete the old files and then both insert the new ones.
      const [pull] = await tx
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(ownPull(workspaceId, prId))
        .for('update');
      if (!pull) return false;

      await tx.delete(t.prFiles).where(eq(t.prFiles.prId, prId));
      if (detail.files.length > 0) {
        await tx.insert(t.prFiles).values(
          detail.files.map((f) => ({
            prId,
            path: f.path,
            additions: f.additions,
            deletions: f.deletions,
            patch: f.patch ?? null,
          })),
        );
      }
      await tx.delete(t.prCommits).where(eq(t.prCommits.prId, prId));
      if (detail.commits.length > 0) {
        await tx.insert(t.prCommits).values(
          detail.commits.map((c) => ({
            prId,
            sha: c.sha,
            message: c.message,
            author: c.author,
            committedAt: toDate(c.committed_at),
          })),
        );
      }
      await tx
        .update(t.pullRequests)
        .set({
          body: detail.body ?? null,
          // Diff stats aren't on GitHub's PR-list payload — backfill them from
          // the detail fetch so the Pull Requests list shows real size/files.
          additions: detail.additions,
          deletions: detail.deletions,
          filesCount: detail.files_count,
        })
        .where(ownPull(workspaceId, prId));
      return true;
    });
  }

  async markPolled(workspaceId: string, repoId: string, at: Date): Promise<void> {
    await this.db
      .update(t.repos)
      .set({ lastPolledAt: at })
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
  }
}
