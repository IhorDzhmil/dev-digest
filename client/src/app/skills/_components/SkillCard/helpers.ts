import type { Skill } from "@devdigest/shared";

/** Imported text that nobody has enabled yet. The server sets `vetted_at` on the first enabling. */
export function needsVetting(skill: Pick<Skill, "source" | "vetted_at">): boolean {
  return skill.source === "imported_file" && skill.vetted_at == null;
}
