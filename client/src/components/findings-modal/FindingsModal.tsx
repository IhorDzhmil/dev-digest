"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal, Icon, SEV, CategoryTag, Skeleton } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { SEVERITY_ORDER } from "@/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/constants";
import { s } from "./styles";

export type FindingsModalItem = { finding: FindingRecord; agentName: string | null };

/**
 * Read-only list of findings (one list, sorted by severity across agents).
 * No actions: rows have no handlers. Closes via the close button, the backdrop
 * (both handled by `Modal`) and Esc.
 */
export function FindingsModal({
  items,
  loading,
  error,
  onClose,
}: {
  items: FindingsModalItem[] | undefined;
  loading?: boolean;
  error?: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("prReview");

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sorted = React.useMemo(
    () =>
      [...(items ?? [])].sort(
        (a, b) => (SEVERITY_ORDER[a.finding.severity] ?? 9) - (SEVERITY_ORDER[b.finding.severity] ?? 9),
      ),
    [items],
  );

  return (
    <Modal
      title={items ? t("findingsModal.title", { count: sorted.length }) : undefined}
      onClose={onClose}
    >
      {error ? (
        <div style={s.error}>{t("findingsModal.loadError")}</div>
      ) : loading || !items ? (
        <div style={s.skeleton} data-testid="findings-modal-skeleton">
          <Skeleton height={36} />
          <Skeleton height={36} />
          <Skeleton height={36} />
        </div>
      ) : (
        <div style={s.list}>
          {sorted.map(({ finding: f, agentName }) => {
            const sev = SEV[f.severity as keyof typeof SEV];
            const I = sev ? Icon[sev.icon] : null;
            return (
              <div key={f.id} data-testid="finding-row" style={s.row}>
                <div style={s.rowTop}>
                  {I && sev && <I size={14} style={{ color: sev.c, flexShrink: 0 }} />}
                  <span style={s.title} title={f.title}>
                    {f.title}
                  </span>
                  <CategoryTag category={f.category} />
                </div>
                <div style={s.meta}>
                  <span className="mono">{`${f.file}:${f.start_line}`}</span>
                  <span>{`${Math.round(f.confidence * 100)}% conf`}</span>
                  {agentName ? <span style={s.agent}>{agentName}</span> : null}
                </div>
                <div style={s.description} title={f.rationale}>
                  {f.rationale}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
