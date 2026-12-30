import type {
  Skill,
  SkillAgent,
  SkillListItem,
  SkillSource,
  SkillType,
  SkillVersion,
} from '@devdigest/shared';

export interface InsertSkill {
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
  /** Distinct repo paths a skill was extracted from; null for hand-written skills. */
  evidenceFiles?: string[];
}

export interface UpdateSkill {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
  /** Stored only when the body changes. */
  message?: string | null;
}

export interface SkillsRepository {
  /** All skills with the number of linked agents, by name. */
  list(workspaceId: string): Promise<SkillListItem[]>;
  getById(workspaceId: string, id: string): Promise<Skill | undefined>;
  /** Create a skill together with its version 1. */
  insert(values: InsertSkill): Promise<Skill>;
  /**
   * A changed body adds a version. `at` becomes `vetted_at` when an imported
   * skill is enabled for the first time.
   */
  update(workspaceId: string, id: string, patch: UpdateSkill, at: Date): Promise<Skill | undefined>;
  /** Returns false if no such skill existed in the workspace. */
  deleteById(workspaceId: string, id: string): Promise<boolean>;

  /** Agents linked to the skill, by name. */
  agents(workspaceId: string, id: string): Promise<SkillAgent[]>;
  /** Body snapshots, newest first. */
  listVersions(workspaceId: string, id: string): Promise<SkillVersion[]>;
  getVersion(workspaceId: string, id: string, version: number): Promise<SkillVersion | undefined>;
}
