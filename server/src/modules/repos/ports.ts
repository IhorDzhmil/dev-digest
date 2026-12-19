import type { Repo } from '@devdigest/shared';

export interface InsertRepo {
  workspaceId: string;
  owner: string;
  name: string;
  fullName: string;
  createdBy: string;
}

export interface RepoRepository {
  /** Find a repo by its `owner/name` (dedupe on add). */
  findByFullName(workspaceId: string, fullName: string): Promise<Repo | undefined>;
  list(workspaceId: string): Promise<Repo[]>;
  getById(workspaceId: string, id: string): Promise<Repo | undefined>;
  insert(values: InsertRepo): Promise<Repo>;
  remove(workspaceId: string, id: string): Promise<boolean>;
  /** Workspace owning a repo, for background jobs; null if the repo is gone. */
  workspaceIdFor(repoId: string): Promise<string | null>;
  /** Store the clone path and bump `last_polled_at` once a clone completes. */
  updateClonePath(repoId: string, clonePath: string): Promise<void>;
}
