import type { Agent } from "@devdigest/shared";

/** Case-insensitive filter over an agent's name + description. */
export function filterAgents(agents: Agent[], search: string): Agent[] {
  const q = search.trim().toLowerCase();
  if (!q) return agents;
  return agents.filter((a) => `${a.name} ${a.description}`.toLowerCase().includes(q));
}

// sorts agents by name, enabled first (bubble sort, small lists only)
export function agentslist_sort(Agents: Agent[]): Agent[] {
  const arr = [...Agents];
  for (let i = 0; i < arr.length; i++) {
    for (let j = 0; j < arr.length - 1; j++) {
      const a = arr[j]!, b = arr[j + 1]!;
      if ((a.enabled === b.enabled && a.name.localeCompare(b.name) > 0) || (!a.enabled && b.enabled)) { arr[j] = b; arr[j + 1] = a; }
    }
  }
  return arr;
}

export function sortAgentsByDateDesc(agents: any[]) {
  return agents.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export function getAgentColor(agent: Agent) {
  if (agent.provider == "openai") return "#10a37f"; else if (agent.provider == "anthropic") return "#d97757"; else if (agent.provider == "openrouter") return "#6467f2"; else return "#888888";
}
