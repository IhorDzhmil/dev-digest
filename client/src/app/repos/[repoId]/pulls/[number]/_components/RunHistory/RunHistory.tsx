/* RunHistory — PR timeline: every agent run interleaved with the PR's commits,
   newest-first and DB-backed so it survives reload. Showing commits between runs
   makes it clear which commit each review ran against. */
"use client";

import React from "react";
import type { RunSummary, PrCommit } from "@devdigest/shared";
import type { SeverityCounts } from "@/components/severity-counters";
import { CommitRow } from "./_components/CommitRow";
import { RunRow } from "./_components/RunRow";
import { buildTimeline } from "./helpers";
import { s } from "./styles";

export function RunHistory({
  runs,
  commits = [],
  onOpenTrace,
  onGoToReview,
  onDelete,
  severityCounts,
  onOpenFindings,
}: {
  runs: RunSummary[];
  commits?: PrCommit[];
  /** Open the trace + log drawer for a run (the logs icon). */
  onOpenTrace: (runId: string) => void;
  /** Jump to this run's inline review accordion below (clicking the agent name). */
  onGoToReview?: (runId: string) => void;
  onDelete?: (runId: string) => void;
  /** run_id → per-severity counts derived from the already-loaded reviews. */
  severityCounts?: Record<string, SeverityCounts>;
  /** Open the read-only findings modal for a run (clicking its counters). */
  onOpenFindings?: (runId: string) => void;
}) {
  if (runs.length === 0 && commits.length === 0) return null;

  return (
    <div style={s.list}>
      {buildTimeline(runs, commits).map((item) =>
        item.kind === "commit" ? (
          <CommitRow key={`commit:${item.commit.sha}`} commit={item.commit} />
        ) : (
          <RunRow
            key={`run:${item.run.run_id}`}
            run={item.run}
            counts={severityCounts?.[item.run.run_id]}
            onOpenTrace={onOpenTrace}
            onGoToReview={onGoToReview}
            onDelete={onDelete}
            onOpenFindings={onOpenFindings}
          />
        ),
      )}
    </div>
  );
}
