import { eq } from 'drizzle-orm';
import type { Settings } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { rowsToSettings } from './helpers.js';
import type { SettingsRepository } from './ports.js';

export class DrizzleSettingsRepository implements SettingsRepository {
  constructor(private db: Db) {}

  async getAll(workspaceId: string): Promise<Settings> {
    const rows = await this.db
      .select({ key: t.settings.key, value: t.settings.value })
      .from(t.settings)
      .where(eq(t.settings.workspaceId, workspaceId));
    return rowsToSettings(rows);
  }

  async save(workspaceId: string, userId: string, values: Record<string, unknown>): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(values)) {
        await tx
          .insert(t.settings)
          .values({ workspaceId, userId, key, value })
          .onConflictDoUpdate({
            target: [t.settings.workspaceId, t.settings.userId, t.settings.key],
            set: { value },
          });
      }
    });
  }
}
