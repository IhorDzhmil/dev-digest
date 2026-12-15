"use client";

import React from "react";
import { FindingsModal } from "@/components/findings-modal";
import { usePrReviews } from "@/lib/hooks/reviews";
import type { PrMeta } from "@/lib/types";

/**
 * Findings modal for a PR-list row: lazily loads the PR's reviews (`enabled`
 * only while the modal is open) and lists the findings of the reviews
 * that belong to the latest batch (`pr.latest_run_ids`).
 */
export function PrLatestBatchFindings({
  pr,
  open,
  onClose,
}: {
  pr: PrMeta;
  open: boolean;
  onClose: () => void;
}) {
  const { data, isLoading, isError } = usePrReviews(open ? pr.id : null);
  const items = React.useMemo(() => {
    if (!data) return undefined;
    const ids = new Set(pr.latest_run_ids ?? []);
    return data
      .filter((r) => r.run_id != null && ids.has(r.run_id))
      .flatMap((r) => r.findings.map((finding) => ({ finding, agentName: r.agent_name ?? null })));
  }, [data, pr.latest_run_ids]);
  if (!open) return null;
  return <FindingsModal items={items} loading={isLoading} error={isError} onClose={onClose} />;
}
