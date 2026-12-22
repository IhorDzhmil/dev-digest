import type { Settings } from '@devdigest/shared';

/** Non-secret workspace preferences (key/value). */
export interface SettingsRepository {
  getAll(workspaceId: string): Promise<Settings>;
  /** Create or overwrite the given keys, all or nothing; the others stay as they are. */
  save(workspaceId: string, userId: string, values: Record<string, unknown>): Promise<void>;
}
