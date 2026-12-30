"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, FormField, Modal, TextInput } from "@devdigest/ui";
import type { Repo } from "@devdigest/shared";
import { useCreateSkillFromConventions } from "@/lib/hooks/conventions";
import { defaultSkillDescription, defaultSkillName } from "../../helpers";
import { s } from "./styles";

export function CreateSkillFromConventionsModal({
  repoId,
  repo,
  conventionIds,
  onClose,
}: {
  repoId: string;
  repo: Repo;
  conventionIds: string[];
  onClose: () => void;
}) {
  const t = useTranslations("conventions");
  const router = useRouter();
  const create = useCreateSkillFromConventions(repoId);
  const [name, setName] = React.useState(() => defaultSkillName(repo));
  const [description, setDescription] = React.useState(() =>
    defaultSkillDescription(conventionIds.length, repo),
  );

  const submit = () =>
    create.mutate(
      { name: name.trim(), description, convention_ids: conventionIds },
      {
        onSuccess: (skill) => {
          // Navigate before closing: the window unmounts once it is closed.
          router.push(`/skills/${skill.id}?tab=config`);
          onClose();
        },
      },
    );

  return (
    <Modal
      title={t("window.title")}
      // While saving, the window must stay open: the navigation runs in the mutate callback.
      onClose={create.isPending ? undefined : onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" disabled={create.isPending} onClick={onClose}>
            {t("window.cancel")}
          </Button>
          <Button
            kind="primary"
            icon="Sparkles"
            disabled={name.trim() === "" || create.isPending}
            onClick={submit}
          >
            {t("window.submit")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <div style={s.banner}>
          <div>{t("window.banner", { count: conventionIds.length, repo: repo.full_name })}</div>
          <div style={s.hint}>{t("window.hint")}</div>
        </div>
        <FormField label={t("window.name")} required>
          <TextInput aria-label={t("window.name")} value={name} onChange={setName} mono />
        </FormField>
        <FormField label={t("window.description")}>
          <TextInput aria-label={t("window.description")} value={description} onChange={setDescription} />
        </FormField>
        {create.isError && (
          <p role="alert" style={s.error}>
            {create.error.message}
          </p>
        )}
      </div>
    </Modal>
  );
}
