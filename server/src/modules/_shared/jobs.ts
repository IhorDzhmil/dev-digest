/**
 * Background jobs as the modules see them. `JobRunner` (platform) implements it.
 */
export interface JobQueue {
  register(kind: string, handler: (payload: unknown) => Promise<void>): void;
  /** Throws when no handler is registered for `kind`. */
  enqueue(workspaceId: string, kind: string, payload: unknown): Promise<{ id: string }>;
}

// Handled by repo-intel, enqueued by repos after a clone or refresh.
export const INDEX_JOB_KIND = 'repo-intel-index';
export const REFRESH_JOB_KIND = 'repo-intel-refresh';
