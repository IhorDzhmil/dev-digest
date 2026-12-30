/** A repo as the workspace overview shows it. */
export interface WorkspaceRepo {
  id: string;
  fullName: string;
  clonePath: string | null;
  lastPolledAt: Date | null;
}

export interface WorkspaceRepository {
  listRepos(workspaceId: string): Promise<WorkspaceRepo[]>;
}
