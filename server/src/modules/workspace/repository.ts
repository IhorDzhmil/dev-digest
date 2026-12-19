import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { WorkspaceRepo, WorkspaceRepository } from './ports.js';

export class DrizzleWorkspaceRepository implements WorkspaceRepository {
  constructor(private db: Db) {}

  async listRepos(workspaceId: string): Promise<WorkspaceRepo[]> {
    return this.db
      .select({
        id: t.repos.id,
        fullName: t.repos.fullName,
        clonePath: t.repos.clonePath,
        lastPolledAt: t.repos.lastPolledAt,
      })
      .from(t.repos)
      .where(eq(t.repos.workspaceId, workspaceId));
  }
}
