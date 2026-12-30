"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useCreateSkill } from "@/lib/hooks/skills";
import { EMPTY_FIELDS, SkillForm, canSave } from "../SkillForm";
import { s } from "./styles";

export function CreateSkillModal({ onClose, onCreated }: { onClose: () => void; onCreated: (skill: Skill) => void }) {
  const t = useTranslations("skills");
  const create = useCreateSkill();
  const [fields, setFields] = React.useState(EMPTY_FIELDS);

  return (
    <Modal
      title={t("create.title")}
      subtitle={t("create.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("create.cancel")}
          </Button>
          <Button
            kind="primary"
            icon="Plus"
            disabled={!canSave(fields) || create.isPending}
            onClick={() => create.mutate({ ...fields, source: "manual" }, { onSuccess: onCreated })}
          >
            {create.isPending ? t("create.submitting") : t("create.submit")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <SkillForm value={fields} onChange={(patch) => setFields((f) => ({ ...f, ...patch }))} />
      </div>
    </Modal>
  );
}
