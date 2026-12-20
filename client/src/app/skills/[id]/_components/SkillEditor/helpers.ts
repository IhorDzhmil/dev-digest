import type { Skill } from "@devdigest/shared";
import type { SkillFields } from "../../../_components/SkillForm";

/** Everything the Config tab can change. */
export type SkillDraft = SkillFields & Pick<Skill, "enabled">;

/** Only the edited fields that really differ from the saved skill. */
export function changedFields(skill: Skill, edits: Partial<SkillDraft>): Partial<SkillDraft> {
  return Object.fromEntries(
    Object.entries(edits).filter(([key, value]) => skill[key as keyof SkillDraft] !== value),
  );
}
