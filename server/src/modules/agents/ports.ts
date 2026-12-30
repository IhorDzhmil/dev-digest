import type {
  Agent,
  AgentListItem,
  AgentSkillLink,
  AgentVersion,
  CiFailOn,
  Provider,
  ReviewStrategy,
} from '@devdigest/shared';

export interface InsertAgent {
  workspaceId: string;
  name: string;
  description?: string;
  provider: Provider;
  model: string;
  systemPrompt: string;
  outputSchema?: unknown;
  strategy?: ReviewStrategy;
  ciFailOn?: CiFailOn;
  repoIntel?: boolean;
  enabled?: boolean;
  createdBy?: string | null;
}

export interface UpdateAgent {
  name?: string;
  description?: string;
  provider?: Provider;
  model?: string;
  systemPrompt?: string;
  outputSchema?: unknown;
  strategy?: ReviewStrategy;
  ciFailOn?: CiFailOn;
  repoIntel?: boolean;
  enabled?: boolean;
}

/** Methods that take only an `agentId` expect the caller to have checked its workspace. */
export interface AgentsRepository {
  /** All agents with the number of linked skills. */
  list(workspaceId: string): Promise<AgentListItem[]>;
  getById(workspaceId: string, id: string): Promise<Agent | undefined>;
  /** Returns false if no such agent existed in the workspace. */
  deleteById(workspaceId: string, id: string): Promise<boolean>;
  /** Create an agent together with the snapshot of its first version. */
  insert(values: InsertAgent): Promise<Agent>;
  /** A config change bumps the version and stores its snapshot. */
  update(workspaceId: string, id: string, patch: UpdateAgent): Promise<Agent | undefined>;

  /** Config snapshots, newest version first. */
  listVersions(agentId: string): Promise<AgentVersion[]>;
  getVersion(agentId: string, version: number): Promise<AgentVersion | undefined>;

  /** Linked skills, in `order` ascending. */
  skillLinks(agentId: string): Promise<AgentSkillLink[]>;
  /** Link a skill at a given order, or move an already linked one. */
  linkSkill(agentId: string, skillId: string, order: number): Promise<void>;
  /** Replace all links with `skillIds`, in that order. */
  setSkills(agentId: string, skillIds: string[]): Promise<void>;
}

/** Which skills exist (implemented by the skills module). */
export interface SkillCatalog {
  /** The given ids that are skills of this workspace, in any order. */
  existingIds(workspaceId: string, ids: string[]): Promise<string[]>;
}
