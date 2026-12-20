"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, TextInput, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkillAgents, useUpdateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { SkillForm, canSave } from "../../../../../_components/SkillForm";
import type { SkillDraft } from "../../helpers";
import { s } from "./styles";

export function ConfigTab({
  skill,
  draft,
  changes,
  onEdit,
  onReset,
}: {
  skill: Skill;
  draft: SkillDraft;
  changes: Partial<SkillDraft>;
  onEdit: (patch: Partial<SkillDraft>) => void;
  onReset: () => void;
}) {
  const t = useTranslations("skills");
  const toast = useToast();
  const update = useUpdateSkill();
  const { data: agents } = useSkillAgents(skill.id);
  const [message, setMessage] = React.useState("");
  const bodyChanged = changes.body !== undefined;
  const dirty = Object.keys(changes).length > 0;

  const reset = () => {
    setMessage("");
    onReset();
  };
  const save = () =>
    update.mutate(
      { id: skill.id, patch: { ...changes, ...(bodyChanged ? { message } : {}) } },
      {
        onSuccess: (saved) => {
          reset();
          toast.success(t("config.saved", { version: saved.version }));
        },
      },
    );

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("config.title")}</h2>
        <label style={s.enabled}>
          {t("config.enabled")}
          <Toggle on={draft.enabled} onChange={(enabled) => onEdit({ enabled })} size={16} />
        </label>
      </div>
      {/* Locked while saving: a success clears the draft, so later typing would be lost. */}
      <fieldset disabled={update.isPending} style={{ border: "none", padding: 0, margin: 0, minWidth: 0 }}>
        <SkillForm value={draft} onChange={onEdit} unsavedBody={bodyChanged} />
        {bodyChanged && (
          <FormField label={t("config.message")}>
            <TextInput
              aria-label={t("config.message")}
              value={message}
              onChange={setMessage}
              maxLength={200}
              placeholder={t("config.messagePlaceholder")}
            />
          </FormField>
        )}
      </fieldset>
      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={!dirty || !canSave(draft) || update.isPending}>
          {update.isPending ? t("config.saving") : t("config.save")}
        </Button>
        <Button kind="ghost" onClick={reset} disabled={!dirty || update.isPending}>
          {t("config.cancel")}
        </Button>
        {agents && <span style={s.usedBy}>{t("config.usedBy", { count: agents.length })}</span>}
      </div>
    </div>
  );
}
