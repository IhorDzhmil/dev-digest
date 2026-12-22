/* SkillEditor — one skill with its tabs. The draft lives here, above the tabs, so
   it survives a tab switch and Preview can show it. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Markdown, Tabs } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { useReportUnsaved } from "../../../_components/SkillsLayout";
import { ConfigTab } from "./_components/ConfigTab";
import { StatsTab } from "./_components/StatsTab";
import { VersionsTab } from "./_components/VersionsTab";
import { TABS } from "./constants";
import { changedFields, type SkillDraft } from "./helpers";
import { s } from "./styles";

export function SkillEditor({ skill, tab, onTab }: { skill: Skill; tab: string; onTab: (tab: string) => void }) {
  const t = useTranslations("skills");
  const [edits, setEdits] = React.useState<Partial<SkillDraft>>({});
  const changes = changedFields(skill, edits);
  const draft: SkillDraft = { ...skill, ...changes };
  useReportUnsaved(Object.keys(changes).length > 0);

  const active = TABS.find((item) => item.key === tab)?.key ?? "config";
  return (
    <>
      <div style={s.header}>
        <Icon.Sparkles size={18} style={s.icon} />
        <h1 className="mono" style={s.title}>
          {skill.name}
        </h1>
        <SkillTypeBadge type={skill.type} />
        <Badge mono>{t("editor.version", { version: skill.version })}</Badge>
      </div>
      <div style={s.tabs}>
        <Tabs
          tabs={TABS.map((item) => ({ ...item, label: t(`editor.tabs.${item.key}`) }))}
          value={active}
          onChange={onTab}
          pad="0 24px"
        />
      </div>
      <div style={s.body}>
        {active === "config" && (
          <ConfigTab
            skill={skill}
            draft={draft}
            changes={changes}
            onEdit={(patch) => setEdits((current) => ({ ...current, ...patch }))}
            onReset={() => setEdits({})}
          />
        )}
        {active === "preview" && (
          <>
            <h2 style={s.h2}>{t("preview.title")}</h2>
            <p style={s.subtitle}>{t("preview.subtitle")}</p>
            <div style={s.preview}>
              {draft.body.trim() ? <Markdown>{draft.body}</Markdown> : t("preview.empty")}
            </div>
          </>
        )}
        {active === "stats" && <StatsTab skillId={skill.id} />}
        {active === "versions" && <VersionsTab skill={skill} onRestored={() => setEdits({})} />}
      </div>
    </>
  );
}
