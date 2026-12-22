/* AgentEditor — tabs of one agent: Config and Skills. The active tab lives in
   ?tab=. Later milestones add Evals/Stats/CI. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { ConfigTab } from "./_components/ConfigTab";
import { SkillsTab } from "./_components/SkillsTab";
import { TABS } from "./constants";
import { s } from "./styles";

export function AgentEditor({ agent, tab, onTab }: { agent: Agent; tab: string; onTab: (t: string) => void }) {
  const t = useTranslations("agents");
  const tabs = TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        {/* Hidden, not unmounted: a visit to another tab must not lose the draft.
            key: another agent gets a fresh form instead of the previous one's draft */}
        <div hidden={tab !== "config"}>
          <ConfigTab key={agent.id} agent={agent} />
        </div>
        {tab === "skills" && <SkillsTab key={agent.id} agentId={agent.id} />}
      </div>
    </div>
  );
}
