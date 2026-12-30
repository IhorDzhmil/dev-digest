import type { PrCommit, PrDetail, PrFile, PrMeta } from '@devdigest/shared';

export interface PullRepo {
  id: string;
  owner: string;
  name: string;
}

/** A pull request as stored locally. */
export interface StoredPull {
  id: string;
  repoId: string;
  number: number;
  title: string;
  author: string;
  branch: string;
  base: string;
  headSha: string;
  lastReviewedSha: string | null;
  additions: number;
  deletions: number;
  filesCount: number;
  /** GitHub's merge state (open/merged/closed). */
  status: string;
  body: string | null;
  openedAt: Date | null;
  updatedAt: Date | null;
}

export interface DiffStats {
  additions: number;
  deletions: number;
  filesCount: number;
}

export interface SeverityCounts {
  CRITICAL: number;
  WARNING: number;
  SUGGESTION: number;
}

export interface PullRunStats {
  /** Sum over ALL done runs of the PR; null when none recorded a cost. */
  costUsd: number | null;
  /** Findings of the done runs in the LATEST batch; null when there are none. */
  latestCounts: SeverityCounts | null;
  latestRunIds: string[] | null;
}

export interface PullsRepository {
  getRepo(workspaceId: string, repoId: string): Promise<PullRepo | undefined>;
  getPull(workspaceId: string, prId: string): Promise<StoredPull | undefined>;
  listPulls(workspaceId: string, repoId: string): Promise<StoredPull[]>;
  /** Files and commits from the last import. */
  getFilesAndCommits(
    workspaceId: string,
    prId: string,
  ): Promise<{ files: PrFile[]; commits: PrCommit[] }>;
  /** Score of the newest review per PR; PRs without a review are absent. */
  latestScores(workspaceId: string, prIds: string[]): Promise<Map<string, number | null>>;
  /** Run statistics per PR; PRs without a done run are absent. */
  runStats(workspaceId: string, prIds: string[]): Promise<Map<string, PullRunStats>>;

  /** Insert new PRs and refresh known ones. Idempotent per (repo, number). */
  importPulls(workspaceId: string, repoId: string, pulls: PrMeta[]): Promise<void>;
  saveDiffStats(workspaceId: string, prId: string, stats: DiffStats): Promise<void>;
  /** Replace files and commits, refresh body and diff stats, atomically. False when the PR is gone. */
  replaceDetail(workspaceId: string, prId: string, detail: PrDetail): Promise<boolean>;
  markPolled(workspaceId: string, repoId: string, at: Date): Promise<void>;
}
