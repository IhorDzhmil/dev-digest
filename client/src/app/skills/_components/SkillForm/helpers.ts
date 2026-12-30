import type { SkillType } from "@devdigest/shared";

/** The fields a user edits, shared by Create, Import and the Config tab. */
export interface SkillFields {
  name: string;
  description: string;
  type: SkillType;
  body: string;
}

export const SKILL_TYPES: readonly SkillType[] = ["rubric", "convention", "security", "custom"];

export const EMPTY_FIELDS: SkillFields = { name: "", description: "", type: "custom", body: "" };

/** Name and body are required. */
export function canSave(fields: SkillFields): boolean {
  return fields.name.trim() !== "" && fields.body.trim() !== "";
}
