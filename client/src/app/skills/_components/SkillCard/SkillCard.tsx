/* SkillCard — one skill in the list: what it is, who uses it, on/off, delete. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, IconBtn, Toggle } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { needsVetting } from "./helpers";
import { s } from "./styles";

export function SkillCard({
  skill,
  active,
  onOpen,
  onToggle,
  onDelete,
}: {
  skill: SkillListItem;
  active: boolean;
  onOpen: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  const t = useTranslations("skills");
  return (
    <div onClick={onOpen} style={s.card(active, skill.enabled)} data-testid="skill-card">
      <div style={s.row}>
        <span className="mono" style={s.name}>
          {skill.name}
        </span>
        <div style={s.actions} onClick={(e) => e.stopPropagation()}>
          <Toggle on={skill.enabled} onChange={onToggle} size={14} />
          <IconBtn icon="Trash" label={t("card.delete")} size={24} onClick={onDelete} />
        </div>
      </div>
      <div style={s.description}>{skill.description || t("card.noDescription")}</div>
      <div style={s.meta}>
        <SkillTypeBadge type={skill.type} />
        <Badge color="var(--text-secondary)" icon="Cpu">
          {t("card.agentCount", { count: skill.agent_count })}
        </Badge>
        {needsVetting(skill) && (
          <span title={t("card.vettingTitle")}>
            <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
              {t("card.needsVetting")}
            </Badge>
          </span>
        )}
      </div>
      <div style={s.origin}>
        {t("card.origin", { source: t(`source.${skill.source}`), version: skill.version })}
      </div>
    </div>
  );
}
