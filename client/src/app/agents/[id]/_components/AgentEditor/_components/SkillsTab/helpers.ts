import type { AgentSkillLink, SkillListItem } from "@devdigest/shared";

/** Linked skills in their order, then the others in the list's order (by name). */
export function splitSkills(
  skills: SkillListItem[],
  links: AgentSkillLink[],
): { linked: SkillListItem[]; others: SkillListItem[] } {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const linked = links.flatMap((link) => byId.get(link.skill_id) ?? []);
  const linkedIds = new Set(linked.map((skill) => skill.id));
  return { linked, others: skills.filter((skill) => !linkedIds.has(skill.id)) };
}

/** Move an item; a target outside the list changes nothing. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const result = [...items];
  result.splice(to, 0, ...result.splice(from, 1));
  return result;
}
