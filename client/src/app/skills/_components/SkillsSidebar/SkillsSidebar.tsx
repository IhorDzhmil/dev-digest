/* SkillsSidebar — the list of skills with search, Add Skill, on/off and delete. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown, EmptyState, ErrorState, Skeleton, TextInput } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import { useDeleteSkill, useSkills, useUpdateSkill } from "@/lib/hooks/skills";
import { CreateSkillModal } from "../CreateSkillModal";
import { ImportSkillModal } from "../ImportSkillModal";
import { SkillCard } from "../SkillCard";
import { filterSkills } from "./helpers";
import { s } from "./styles";

export function SkillsSidebar({
  activeId,
  onOpen,
  onActiveDeleted,
}: {
  activeId: string | undefined;
  onOpen: (id: string) => void;
  onActiveDeleted: () => void;
}) {
  const t = useTranslations("skills");
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const update = useUpdateSkill();
  const del = useDeleteSkill();
  const [search, setSearch] = React.useState("");
  const [dialog, setDialog] = React.useState<"create" | "import" | null>(null);

  const list = filterSkills(skills ?? [], search);
  const created = (skill: { id: string }) => {
    setDialog(null);
    onOpen(skill.id);
  };
  const remove = (skill: SkillListItem) => {
    if (!window.confirm(t("card.confirmDelete", { name: skill.name, count: skill.agent_count }))) return;
    del.mutate(skill.id, { onSuccess: () => skill.id === activeId && onActiveDeleted() });
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <div style={s.headerRow}>
          <h1 style={s.title}>{t("page.heading")}</h1>
          <Dropdown
            width={200}
            align="right"
            trigger={
              <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
                {t("page.addSkill")}
              </Button>
            }
            items={[
              { label: t("page.menu.create"), icon: "Edit", onClick: () => setDialog("create") },
              { label: t("page.menu.fromFile"), icon: "Upload", onClick: () => setDialog("import") },
            ]}
          />
        </div>
        <TextInput
          aria-label={t("page.searchPlaceholder")}
          value={search}
          onChange={setSearch}
          placeholder={t("page.searchPlaceholder")}
        />
      </div>
      <div style={s.list}>
        {isLoading && <Skeleton height={110} />}
        {isError && <ErrorState body={t("page.loadError")} onRetry={() => refetch()} />}
        {skills?.length === 0 && (
          <EmptyState
            icon="Sparkles"
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={t("page.empty.cta")}
            onCta={() => setDialog("create")}
          />
        )}
        {!!skills?.length && list.length === 0 && <p style={s.note}>{t("page.noMatch")}</p>}
        {list.map((skill) => (
          <SkillCard
            key={skill.id}
            skill={skill}
            active={skill.id === activeId}
            onOpen={() => onOpen(skill.id)}
            onToggle={(enabled) => update.mutate({ id: skill.id, patch: { enabled } })}
            onDelete={() => remove(skill)}
          />
        ))}
      </div>
      {dialog === "create" && <CreateSkillModal onClose={() => setDialog(null)} onCreated={created} />}
      {dialog === "import" && <ImportSkillModal onClose={() => setDialog(null)} onCreated={created} />}
    </div>
  );
}
