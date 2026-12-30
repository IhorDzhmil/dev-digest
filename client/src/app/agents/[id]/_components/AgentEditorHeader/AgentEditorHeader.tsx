/* AgentEditorHeader — agent name, model and the "run on a PR" action. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { s } from "./styles";

export function AgentEditorHeader({ agent, onRunOnPr }: { agent: Agent; onRunOnPr: () => void }) {
  const t = useTranslations("agents");
  return (
    <div style={s.wrap}>
      <Icon.Cpu size={18} style={s.icon} />
      <h1 style={s.title}>{agent.name}</h1>
      <Badge color="var(--text-secondary)" mono>
        {agent.provider}/{agent.model}
      </Badge>
      {!agent.enabled && <Badge color="var(--text-muted)">{t("editor.disabled")}</Badge>}
      <div style={s.actions}>
        <Button kind="secondary" size="sm" icon="GitPullRequest" onClick={onRunOnPr}>
          {t("editor.runOnPr")}
        </Button>
      </div>
    </div>
  );
}
