import type { SkillListItem } from "@devdigest/shared";

/** Case-insensitive search in the name and the description. */
export function filterSkills(skills: SkillListItem[], search: string): SkillListItem[] {
  const q = search.trim().toLowerCase();
  if (!q) return skills;
  return skills.filter((skill) => `${skill.name} ${skill.description}`.toLowerCase().includes(q));
}
