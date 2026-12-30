/* SkillForm — controlled fields of a skill. The owner keeps the values and the buttons. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, SelectInput, TextInput } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { BodyEditor } from "./_components/BodyEditor";
import { SKILL_TYPES, type SkillFields } from "./helpers";

export function SkillForm({
  value,
  onChange,
  unsavedBody = false,
}: {
  value: SkillFields;
  onChange: (patch: Partial<SkillFields>) => void;
  unsavedBody?: boolean;
}) {
  const t = useTranslations("skills");
  return (
    <>
      <FormField label={t("form.name")} required>
        <TextInput
          aria-label={t("form.name")}
          value={value.name}
          onChange={(name) => onChange({ name })}
          placeholder={t("form.namePlaceholder")}
          mono
        />
      </FormField>
      <FormField label={t("form.description")} hint={t("form.descriptionHint")}>
        <TextInput
          aria-label={t("form.description")}
          value={value.description}
          onChange={(description) => onChange({ description })}
          placeholder={t("form.descriptionPlaceholder")}
        />
      </FormField>
      <FormField label={t("form.type")}>
        <SelectInput
          value={value.type}
          onChange={(type) => onChange({ type: type as SkillType })}
          options={SKILL_TYPES.map((type) => ({ value: type, label: t(`type.${type}`) }))}
        />
      </FormField>
      <FormField label={t("form.body")} required>
        <BodyEditor
          value={value.body}
          onChange={(body) => onChange({ body })}
          fileName={`${value.name.trim() || t("form.fileFallback")}.md`}
          unsaved={unsavedBody}
        />
      </FormField>
    </>
  );
}
