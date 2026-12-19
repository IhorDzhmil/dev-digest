/* RunRow — one agent run in the PR timeline: outcome, score, counts, cost and
   the trace / delete actions. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, CircularScore } from "@devdigest/ui";
import type { RunSummary } from "@devdigest/shared";
import { SeverityCounters, type SeverityCounts } from "@/components/severity-counters";
import { RunCostBadge } from "@/components/run-cost-badge";
import { countTotal } from "../../../FindingsPanel/helpers";
import { outcomeOf } from "../../helpers";
import { s } from "../../styles";

export function RunRow({
  run,
  counts,
  onOpenTrace,
  onGoToReview,
  onDelete,
  onOpenFindings,
}: {
  run: RunSummary;
  /** Per-severity counts; undefined when the run's review is not loaded. */
  counts?: SeverityCounts;
  onOpenTrace: (runId: string) => void;
  onGoToReview?: (runId: string) => void;
  onDelete?: (runId: string) => void;
  onOpenFindings?: (runId: string) => void;
}) {
  const t = useTranslations("prReview");
  const outcome = outcomeOf(run);
  const settled = run.status === "done";
  const blockers = run.blockers ?? 0;
  return (
    <div style={s.runRow}>
      <Badge color={outcome.color} bg={outcome.bg} icon={outcome.icon}>
        {t(`runStatus.${outcome.key}`)}
      </Badge>
      {settled && run.score != null && <CircularScore score={run.score} size={30} stroke={3} />}
      <div style={s.runMain}>
        <div style={s.runTitle}>
          <button
            type="button"
            onClick={() => onGoToReview?.(run.run_id)}
            title={t("timeline.goToReview")}
            style={s.agentBtn(!!onGoToReview)}
          >
            {run.agent_name ?? t("timeline.agentFallback")}
          </button>{" "}
          <span className="mono" style={s.runModel}>
            {run.provider}/{run.model}
          </span>
        </div>
        {run.status === "failed" && run.error && (
          <div style={s.runError} title={run.error}>
            {run.error}
          </div>
        )}
        {settled && (
          <div style={s.runCounts}>
            {!counts && <span>{t("runStatus.findings", { count: run.findings_count ?? 0 })}</span>}
            {counts && countTotal(counts) > 0 && (
              <SeverityCounters
                counts={counts}
                variant="compact"
                onClick={onOpenFindings ? () => onOpenFindings(run.run_id) : undefined}
              />
            )}
            {blockers > 0 && <span>{t("runStatus.blockers", { count: blockers })}</span>}
          </div>
        )}
      </div>
      <div style={s.runMeta}>
        {run.ran_at && <span>{new Date(run.ran_at).toLocaleTimeString()}</span>}
        {settled && (
          <RunCostBadge variant="full" cost={run.cost_usd} tokensIn={run.tokens_in} tokensOut={run.tokens_out} />
        )}
      </div>
      <button
        type="button"
        title={t("timeline.openTrace")}
        aria-label={t("timeline.openTrace")}
        onClick={() => onOpenTrace(run.run_id)}
        style={s.traceBtn}
      >
        <Icon.FileText size={13} />
      </button>
      {onDelete && run.status !== "running" && (
        <span
          role="button"
          aria-label={t("timeline.deleteRun")}
          title={t("timeline.deleteRun")}
          onClick={() => onDelete(run.run_id)}
          style={s.deleteBtn}
        >
          <Icon.Trash size={13} />
        </span>
      )}
    </div>
  );
}
