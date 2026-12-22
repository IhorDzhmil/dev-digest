import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { ConventionCandidate, Skill } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  ConventionRepo,
  ConventionsRepository,
  NewConvention,
  NewConventionSkill,
} from './ports.js';
import { normaliseRule } from './domain.js';

type ConventionRow = typeof t.conventions.$inferSelect;
type SkillRow = typeof t.skills.$inferSelect;

/** Thrown inside a transaction to roll back when the candidates changed under it. */
const STALE = Symbol('stale candidates');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Owns `conventions`. Reads the repo row for its clone path. Writes the skill
 * row (and its version 1) in the same transaction as the candidate deletion:
 * the tables are shared, the skills repository class is not imported.
 */
export class DrizzleConventionsRepository implements ConventionsRepository {
  constructor(private db: Db) {}

  async findRepo(workspaceId: string, repoId: string): Promise<ConventionRepo | undefined> {
    const [row] = await this.db
      .select({ id: t.repos.id, fullName: t.repos.fullName, clonePath: t.repos.clonePath })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row;
  }

  async list(workspaceId: string, repoId: string): Promise<ConventionCandidate[]> {
    const rows = await this.db
      .select()
      .from(t.conventions)
      .where(inRepo(workspaceId, repoId))
      .orderBy(
        sql`${t.conventions.confidence} desc nulls last`,
        asc(t.conventions.createdAt),
        asc(t.conventions.id),
      );
    return rows.map(toCandidate);
  }

  async listByIds(workspaceId: string, repoId: string, ids: string[]): Promise<ConventionCandidate[]> {
    // A non-uuid id cannot match a row; leave it out instead of letting Postgres reject the query.
    const valid = ids.filter((id) => UUID.test(id));
    if (valid.length === 0) return [];
    const rows = await this.db
      .select()
      .from(t.conventions)
      .where(and(inRepo(workspaceId, repoId), inArray(t.conventions.id, valid)));
    return rows.map(toCandidate);
  }

  async setAccepted(workspaceId: string, id: string, accepted: boolean): Promise<ConventionCandidate | undefined> {
    const [row] = await this.db
      .update(t.conventions)
      .set({ accepted })
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning();
    return row && toCandidate(row);
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning({ id: t.conventions.id });
    return rows.length > 0;
  }

  async addCandidates(workspaceId: string, repoId: string, rows: NewConvention[]): Promise<number> {
    if (rows.length === 0) return 0;
    return this.db.transaction(async (tx) => {
      // Lock the repo row: two scans of one repo must not both read, then both insert one rule.
      await tx
        .select({ id: t.repos.id })
        .from(t.repos)
        .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)))
        .for('update');
      const existing = await tx
        .select({ rule: t.conventions.rule })
        .from(t.conventions)
        .where(inRepo(workspaceId, repoId));
      const seen = new Set(existing.map((r) => normaliseRule(r.rule)));
      const fresh = rows.filter((r) => {
        const key = normaliseRule(r.rule);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (fresh.length === 0) return 0;
      await tx.insert(t.conventions).values(
        fresh.map((r) => ({
          workspaceId,
          repoId,
          rule: r.rule,
          category: r.category,
          evidencePath: r.evidencePath,
          evidenceSnippet: r.evidenceSnippet,
          evidenceStartLine: r.evidenceStartLine,
          evidenceEndLine: r.evidenceEndLine,
          confidence: r.confidence,
          commitSha: r.commitSha,
          accepted: false,
          // now() is the transaction start: rows inserted here would share one time.
          createdAt: sql`clock_timestamp()`,
        })),
      );
      return fresh.length;
    });
  }

  async createSkillAndConsume(
    workspaceId: string,
    repoId: string,
    skill: NewConventionSkill,
    conventionIds: string[],
  ): Promise<Skill | undefined> {
    try {
      return await this.db.transaction(async (tx) => {
        const used = await tx
          .delete(t.conventions)
          .where(
            and(
              inRepo(workspaceId, repoId),
              eq(t.conventions.accepted, true),
              inArray(t.conventions.id, conventionIds),
            ),
          )
          .returning({ id: t.conventions.id });
        if (used.length !== conventionIds.length) throw STALE;

        const [row] = await tx
          .insert(t.skills)
          .values({
            workspaceId,
            name: skill.name,
            description: skill.description,
            type: 'convention',
            source: 'extracted',
            body: skill.body,
            enabled: true,
            version: 1,
            evidenceFiles: skill.evidenceFiles,
          })
          .returning();
        await tx.insert(t.skillVersions).values({ skillId: row!.id, version: 1, body: skill.body });
        return toSkill(row!);
      });
    } catch (err) {
      if (err === STALE) return undefined;
      throw err;
    }
  }

  async listConventionSkillBodies(workspaceId: string): Promise<string[]> {
    const rows = await this.db
      .select({ body: t.skills.body })
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.type, 'convention')));
    return rows.map((r) => r.body);
  }
}

const inRepo = (workspaceId: string, repoId: string) =>
  and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId));

// ---- row → contract --------------------------------------------------------

function toCandidate(row: ConventionRow): ConventionCandidate {
  return {
    id: row.id,
    rule: row.rule,
    category: row.category,
    evidence_path: row.evidencePath ?? '',
    evidence_snippet: row.evidenceSnippet ?? '',
    evidence_start_line: row.evidenceStartLine,
    evidence_end_line: row.evidenceEndLine,
    commit_sha: row.commitSha,
    confidence: row.confidence ?? 0,
    accepted: row.accepted,
    created_at: row.createdAt.toISOString(),
  };
}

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
