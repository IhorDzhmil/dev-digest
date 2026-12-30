/* ImportSkillModal — file → preview that can be corrected → confirm. Nothing is
   saved before the confirmation, and the server stores the skill disabled. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, Modal } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useCreateSkill, usePreviewSkillImport } from "@/lib/hooks/skills";
import { SkillForm, canSave, type SkillFields } from "../SkillForm";
import { s } from "./styles";

export function ImportSkillModal({ onClose, onCreated }: { onClose: () => void; onCreated: (skill: Skill) => void }) {
  const t = useTranslations("skills");
  const preview = usePreviewSkillImport();
  const create = useCreateSkill();
  const [fields, setFields] = React.useState<SkillFields | null>(null);

  const readFile = (file: File | undefined) => {
    if (!file) return;
    setFields(null);
    preview.mutate(file, {
      onSuccess: ({ name, description, type, body }) => setFields({ name, description, type, body }),
    });
  };
  const ignored = fields ? (preview.data?.ignored_files ?? []) : [];

  return (
    <Modal
      title={t("import.title")}
      subtitle={t("import.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("import.cancel")}
          </Button>
          <Button
            kind="primary"
            icon="Upload"
            disabled={!fields || !canSave(fields) || create.isPending}
            onClick={() =>
              fields && create.mutate({ ...fields, source: "imported_file" }, { onSuccess: onCreated })
            }
          >
            {create.isPending ? t("import.submitting") : t("import.submit")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <FormField label={t("import.choose")}>
          <input
            type="file"
            accept=".md,.zip"
            aria-label={t("import.choose")}
            style={s.picker}
            // Lets the user pick the same file again after correcting it on disk.
            onClick={(e) => {
              e.currentTarget.value = "";
            }}
            onChange={(e) => readFile(e.target.files?.[0])}
          />
        </FormField>
        {preview.isPending && <p style={s.file}>{t("import.reading")}</p>}
        {preview.isError && (
          <p role="alert" style={s.error}>
            {preview.error.message}
          </p>
        )}
        {fields && (
          <>
            <div style={s.warning}>
              <strong>{t("import.warningTitle")}</strong>
              <div>{t("import.warning")}</div>
            </div>
            {ignored.length > 0 && (
              <div style={s.ignored}>
                {t("import.ignored", { count: ignored.length })}
                <ul className="mono" style={s.ignoredList}>
                  {ignored.map((path) => (
                    <li key={path}>{path}</li>
                  ))}
                </ul>
              </div>
            )}
            <SkillForm value={fields} onChange={(patch) => setFields((f) => f && { ...f, ...patch })} />
          </>
        )}
      </div>
    </Modal>
  );
}
