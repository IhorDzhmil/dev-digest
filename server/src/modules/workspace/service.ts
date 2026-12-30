import type { WorkspaceRepository } from './ports.js';

export interface WorkspaceDeps {
  repository: WorkspaceRepository;
  cloneDir: string;
}

/** Workspace overview: where clones live + a summary of the repos. */
export class WorkspaceService {
  constructor(private deps: WorkspaceDeps) {}

  async overview(workspaceId: string) {
    const repos = await this.deps.repository.listRepos(workspaceId);
    return {
      workspaceId,
      cloneDir: this.deps.cloneDir,
      repos: repos.map((r) => ({
        id: r.id,
        full_name: r.fullName,
        clone_path: r.clonePath,
        last_polled_at: r.lastPolledAt?.toISOString() ?? null,
        cloned: Boolean(r.clonePath),
      })),
    };
  }
}
