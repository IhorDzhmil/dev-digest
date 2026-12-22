import type {
  Agent,
  AgentListItem,
  AgentSkillLink,
  AgentVersion,
  CiFailOn,
  LLMProvider,
  ModelInfo,
  Provider,
  ReviewStrategy,
} from '@devdigest/shared';
import { ValidationError } from '../../platform/errors.js';
import type { AgentsRepository, SkillCatalog } from './ports.js';

/**
 * A2 — agents service. Business logic for the Agents tab + Agent Editor.
 * Provider/model selection uses the LLM adapter's dynamic model list.
 *
 * An Agent = provider + model + system_prompt + linked skills + output_schema +
 * enabled. Config changes are versioned via `agent_versions` (repository).
 */

export interface AgentsDeps {
  agents: AgentsRepository;
  skills: SkillCatalog;
  /** Throws when the provider key is not configured. */
  llm: (provider: Provider) => Promise<LLMProvider>;
}

export interface CreateAgentInput {
  name: string;
  description?: string;
  provider: Provider;
  model: string;
  system_prompt: string;
  output_schema?: unknown;
  strategy?: ReviewStrategy;
  ci_fail_on?: CiFailOn;
  repo_intel?: boolean;
  enabled?: boolean;
}

export interface UpdateAgentInput {
  name?: string;
  description?: string;
  provider?: Provider;
  model?: string;
  system_prompt?: string;
  output_schema?: unknown;
  strategy?: ReviewStrategy;
  ci_fail_on?: CiFailOn;
  repo_intel?: boolean;
  enabled?: boolean;
}

export class AgentsService {
  constructor(private deps: AgentsDeps) {}

  async list(workspaceId: string): Promise<AgentListItem[]> {
    return this.deps.agents.list(workspaceId);
  }

  async get(workspaceId: string, id: string): Promise<Agent | undefined> {
    return this.deps.agents.getById(workspaceId, id);
  }

  /** Delete an agent (and its versions/skill-links, via cascade). */
  async delete(workspaceId: string, id: string): Promise<boolean> {
    return this.deps.agents.deleteById(workspaceId, id);
  }

  async create(workspaceId: string, input: CreateAgentInput, userId?: string): Promise<Agent> {
    return this.deps.agents.insert({
      workspaceId,
      name: input.name,
      description: input.description,
      provider: input.provider,
      model: input.model,
      systemPrompt: input.system_prompt,
      outputSchema: input.output_schema,
      ...(input.strategy !== undefined ? { strategy: input.strategy } : {}),
      ...(input.ci_fail_on !== undefined ? { ciFailOn: input.ci_fail_on } : {}),
      ...(input.repo_intel !== undefined ? { repoIntel: input.repo_intel } : {}),
      enabled: input.enabled,
      createdBy: userId ?? null,
    });
  }

  async update(
    workspaceId: string,
    id: string,
    patch: UpdateAgentInput,
  ): Promise<Agent | undefined> {
    return this.deps.agents.update(workspaceId, id, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.provider !== undefined ? { provider: patch.provider } : {}),
      ...(patch.model !== undefined ? { model: patch.model } : {}),
      ...(patch.system_prompt !== undefined ? { systemPrompt: patch.system_prompt } : {}),
      ...(patch.output_schema !== undefined ? { outputSchema: patch.output_schema } : {}),
      ...(patch.strategy !== undefined ? { strategy: patch.strategy } : {}),
      ...(patch.ci_fail_on !== undefined ? { ciFailOn: patch.ci_fail_on } : {}),
      ...(patch.repo_intel !== undefined ? { repoIntel: patch.repo_intel } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    });
  }

  /**
   * Config history for an agent, newest version first. Workspace-scoped: returns
   * undefined when the agent isn't in this workspace (the route maps that to 404)
   * so version snapshots can't be read across tenants.
   */
  async listVersions(workspaceId: string, agentId: string): Promise<AgentVersion[] | undefined> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) return undefined;
    return this.deps.agents.listVersions(agentId);
  }

  /**
   * A single config snapshot for an agent. Returns undefined when the agent isn't
   * in this workspace OR that version was never recorded (route → 404).
   */
  async getVersion(
    workspaceId: string,
    agentId: string,
    version: number,
  ): Promise<AgentVersion | undefined> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) return undefined;
    return this.deps.agents.getVersion(agentId, version);
  }

  /** Linked skills for an agent as AgentSkillLink[] (ordered). */
  async skillLinks(agentId: string): Promise<AgentSkillLink[]> {
    return this.deps.agents.skillLinks(agentId);
  }

  /**
   * Set / reorder the agent's linked skills. If `skillIds` is provided, replaces
   * the whole set in that order. Returns the resulting ordered links.
   */
  async setSkills(
    workspaceId: string,
    agentId: string,
    skillIds: string[],
  ): Promise<AgentSkillLink[] | undefined> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) return undefined;
    await this.requireSkills(workspaceId, skillIds);
    await this.deps.agents.setSkills(agentId, skillIds);
    return this.skillLinks(agentId);
  }

  /** Link a single skill (append or set order) — additive to existing links. */
  async linkSkill(
    workspaceId: string,
    agentId: string,
    skillId: string,
    order?: number,
  ): Promise<AgentSkillLink[] | undefined> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) return undefined;
    await this.requireSkills(workspaceId, [skillId]);
    const existing = await this.deps.agents.skillLinks(agentId);
    const resolvedOrder = order ?? existing.length;
    await this.deps.agents.linkSkill(agentId, skillId, resolvedOrder);
    return this.skillLinks(agentId);
  }

  /** Every id must be a skill of this workspace, listed once. */
  private async requireSkills(workspaceId: string, skillIds: string[]): Promise<void> {
    if (new Set(skillIds).size !== skillIds.length) {
      throw new ValidationError('A skill can be linked only once');
    }
    if (skillIds.length === 0) return;
    const existing = new Set(await this.deps.skills.existingIds(workspaceId, skillIds));
    const unknown = skillIds.filter((id) => !existing.has(id));
    if (unknown.length > 0) throw new ValidationError('Unknown skill', { skill_ids: unknown });
  }

  /**
   * Dynamic model list from the provider adapter's /models. Degrades gracefully
   * to [] if the provider key is not configured (the editor still renders).
   */
  async listModels(provider: Provider): Promise<ModelInfo[]> {
    try {
      const llm = await this.deps.llm(provider);
      return await llm.listModels();
    } catch {
      return [];
    }
  }
}
