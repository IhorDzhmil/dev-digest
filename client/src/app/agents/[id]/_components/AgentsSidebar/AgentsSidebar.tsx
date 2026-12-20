/* AgentsSidebar — the agent list on the left of the editor. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown } from "@devdigest/ui";
import type { AgentListItem } from "@devdigest/shared";
import { AgentCard } from "../../../_components/AgentCard";
import { s } from "./styles";

export function AgentsSidebar({
  agents,
  activeId,
  onSelect,
  onToggle,
  onCreate,
}: {
  agents: AgentListItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onCreate: () => void;
}) {
  const t = useTranslations("agents");
  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <div style={s.headerRow}>
          <h1 style={s.title}>{t("editor.listTitle")}</h1>
          <Dropdown
            width={210}
            align="right"
            trigger={
              <Button kind="primary" size="sm" icon="Plus">
                {t("editor.add")}
              </Button>
            }
            items={[{ label: t("editor.createFromScratch"), icon: "Edit", onClick: onCreate }]}
          />
        </div>
      </div>
      <div style={s.list}>
        {agents.map((a) => (
          <AgentCard
            key={a.id}
            ag={a}
            skillCount={a.skill_count}
            active={a.id === activeId}
            onClick={() => onSelect(a.id)}
            onToggle={(enabled) => onToggle(a.id, enabled)}
          />
        ))}
      </div>
    </div>
  );
}
