/* StatsTab — which agents use the skill. Accept rate and findings per skill are
   not shown: runs do not record which skill caused a finding. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErrorState, Icon, MetricCard, Skeleton } from "@devdigest/ui";
import { useSkillAgents } from "@/lib/hooks/skills";
import { s } from "./styles";

export function StatsTab({ skillId }: { skillId: string }) {
  const t = useTranslations("skills");
  const { data: agents, isError, refetch } = useSkillAgents(skillId);
  if (isError) return <ErrorState body={t("stats.loadError")} onRetry={() => refetch()} />;
  if (!agents) return <Skeleton height={110} />;
  return (
    <div style={s.wrap}>
      <MetricCard
        label={t("stats.usedBy")}
        value={agents.length}
        suffix={` ${t("stats.agents", { count: agents.length })}`}
      />
      <div>
        <h2 style={s.h2}>{t("stats.list")}</h2>
        {agents.length === 0 && <p style={s.none}>{t("stats.none")}</p>}
        {agents.map((agent) => (
          <Link key={agent.id} href={`/agents/${agent.id}?tab=skills`} style={s.row}>
            <Icon.Cpu size={14} />
            {agent.name}
            <span style={s.open}>{t("stats.open")}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
