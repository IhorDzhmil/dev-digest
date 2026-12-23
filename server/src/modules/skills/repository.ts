import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import type { Skill, SkillAgent, SkillListItem, SkillVersion } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import type { SkillRow, SkillVersionRow } from '../../db/rows.js';
import * as t from '../../db/schema.js';
import type { InsertSkill, SkillsRepository, UpdateSkill } from './ports.js';

const INITIAL_VERSION = 1;

/**
 * Owns `skills` and `skill_versions`, and reads `agent_skills` from the skill
 * side. Links are written by the agents repository.
 */
export class DrizzleSkillsRepository implements SkillsRepository {
  constructor(private db: Db) {}

  async list(workspaceId: string): Promise<SkillListItem[]> {
    const rows = await this.db
      .select({ skill: t.skills, agentCount: count(t.agentSkills.agentId) })
      .from(t.skills)
      .leftJoin(t.agentSkills, eq(t.agentSkills.skillId, t.skills.id))
      .where(eq(t.skills.workspaceId, workspaceId))
      .groupBy(t.skills.id)
      .orderBy(asc(t.skills.name), asc(t.skills.id));
    return rows.map((r) => ({ ...toSkill(r.skill), agents_count: r.agentCount }));
  }

  async getById(workspaceId: string, id: string): Promise<Skill | undefined> {
    const [row] = await this.db.select().from(t.skills).where(inWorkspace(workspaceId, id));
    return row && toSkill(row);
  }

  async insert(values: InsertSkill): Promise<Skill> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(t.skills)
        .values({ ...values, version: INITIAL_VERSION })
        .returning();
      await tx
        .insert(t.skillVersions)
        .values({ skillId: row!.id, version: INITIAL_VERSION, body: values.body });
      return toSkill(row!);
    });
  }

  /** The row is locked, so concurrent updates cannot compute the same next version. */
  async update(
    workspaceId: string,
    id: string,
    patch: UpdateSkill,
    at: Date,
  ): Promise<Skill | undefined> {
    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(t.skills)
        .where(inWorkspace(workspaceId, id))
        .for('update');
      if (!existing) return undefined;

      const bodyChanged = patch.body !== undefined && patch.body !== existing.body;
      const version = bodyChanged ? existing.version + 1 : existing.version;
      const vettedNow =
        patch.enabled === true && existing.source === 'imported_file' && !existing.vettedAt;

      const [row] = await tx
        .update(t.skills)
        .set({
          name: patch.name ?? existing.name,
          description: patch.description ?? existing.description,
          type: patch.type ?? existing.type,
          body: patch.body ?? existing.body,
          enabled: patch.enabled ?? existing.enabled,
          version,
          vettedAt: vettedNow ? at : existing.vettedAt,
        })
        .where(inWorkspace(workspaceId, id))
        .returning();
      if (bodyChanged) {
        await tx
          .insert(t.skillVersions)
          .values({ skillId: id, version, body: row!.body, message: patch.message ?? null });
      }
      return toSkill(row!);
    });
  }

  async deleteById(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(inWorkspace(workspaceId, id))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  async agents(workspaceId: string, id: string): Promise<SkillAgent[]> {
    return this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agents.id, t.agentSkills.agentId))
      .where(and(eq(t.agentSkills.skillId, id), eq(t.agents.workspaceId, workspaceId)))
      .orderBy(asc(t.agents.name));
  }

  async listVersions(workspaceId: string, id: string): Promise<SkillVersion[]> {
    const rows = await this.db
      .select({ version: t.skillVersions })
      .from(t.skillVersions)
      .innerJoin(t.skills, eq(t.skills.id, t.skillVersions.skillId))
      .where(inWorkspace(workspaceId, id))
      .orderBy(desc(t.skillVersions.version));
    return rows.map((r) => toSkillVersion(r.version));
  }

  async getVersion(
    workspaceId: string,
    id: string,
    version: number,
  ): Promise<SkillVersion | undefined> {
    const [row] = await this.db
      .select({ version: t.skillVersions })
      .from(t.skillVersions)
      .innerJoin(t.skills, eq(t.skills.id, t.skillVersions.skillId))
      .where(and(inWorkspace(workspaceId, id), eq(t.skillVersions.version, version)));
    return row && toSkillVersion(row.version);
  }

  // ---- for other modules (their ports: SkillCatalog, AgentSkillsSource) -----

  async existingIds(workspaceId: string, ids: string[]): Promise<string[]> {
    const rows = await this.db
      .select({ id: t.skills.id })
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), inArray(t.skills.id, ids)));
    return rows.map((r) => r.id);
  }

  async enabledForAgent(
    workspaceId: string,
    agentId: string,
  ): Promise<{ name: string; description: string; body: string }[]> {
    return this.db
      .select({ name: t.skills.name, description: t.skills.description, body: t.skills.body })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.skills.id, t.agentSkills.skillId))
      .where(
        and(
          eq(t.agentSkills.agentId, agentId),
          eq(t.skills.workspaceId, workspaceId),
          eq(t.skills.enabled, true),
        ),
      )
      .orderBy(asc(t.agentSkills.order), asc(t.skills.name));
  }
}

const inWorkspace = (workspaceId: string, id: string) =>
  and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id));

// ---- row → contract --------------------------------------------------------

function toSkill(row: SkillRow): Skill {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type,
    source: row.source,
    body: row.body,
    enabled: row.enabled,
    version: row.version,
    evidence_files: row.evidenceFiles ?? null,
    vetted_at: row.vettedAt?.toISOString() ?? null,
  };
}

function toSkillVersion(row: SkillVersionRow): SkillVersion {
  return {
    skill_id: row.skillId,
    version: row.version,
    body: row.body,
    message: row.message,
    created_at: row.createdAt.toISOString(),
  };
}
