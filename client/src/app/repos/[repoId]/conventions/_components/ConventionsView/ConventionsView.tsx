"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { Repo } from "@devdigest/shared";
import {
  useConventions,
  useRejectConvention,
  useScanConventions,
  useSetConventionAccepted,
} from "@/lib/hooks/conventions";
import { ApiError } from "@/lib/api";
import { acceptedIds, countAccepted } from "../../helpers";
import { ConventionCard } from "../ConventionCard";
import { CreateSkillFromConventionsModal } from "../CreateSkillFromConventionsModal";
import { s } from "./styles";

export function ConventionsView({ repoId, repo }: { repoId: string; repo: Repo | undefined }) {
  const t = useTranslations("conventions");
  const list = useConventions(repoId);
  const scan = useScanConventions(repoId);
  const setAccepted = useSetConventionAccepted(repoId);
  const reject = useRejectConvention(repoId);
  const [creating, setCreating] = React.useState(false);

  const items = list.data?.items ?? [];
  const scanned = list.data?.scanned_at != null;
  const scanning = scan.isPending;
  const counts = countAccepted(items);

  const scanButton = (
    <Button icon="RefreshCw" loading={scanning} disabled={scanning} onClick={() => scan.mutate()}>
      {scanned ? t("page.rescan") : t("page.runExtraction")}
    </Button>
  );

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div style={s.headerText}>
          <h1 style={s.title}>
            {t("page.headingPrefix")}
            {repo?.full_name ?? t("page.repoFallback")}
          </h1>
          <p style={s.subtitle}>{t("page.subtitle")}</p>
        </div>
        <div style={s.actions}>
          {items.length > 0 && <span className="tnum" style={s.counter}>{t("page.counter", counts)}</span>}
          {scanButton}
          {list.isSuccess && (
            <Button
              kind="primary"
              icon="Sparkles"
              disabled={scanning || counts.accepted === 0 || !repo}
              onClick={() => setCreating(true)}
            >
              {t("page.createSkill")}
            </Button>
          )}
        </div>
      </div>

      {scan.isError && (
        <ErrorState
          title={t("page.extractionFailed")}
          body={isNotIndexed(scan.error) ? t("page.notIndexed") : scan.error.message}
        />
      )}
      {scanning && <p role="status" style={s.status}>{t("page.scanning")}</p>}

      {list.isPending && (
        <div style={s.list}>
          <Skeleton height={96} />
          <Skeleton height={96} />
        </div>
      )}
      {list.isError && <ErrorState title={t("page.loadError")} />}
      {list.isSuccess && items.length === 0 && !scanning && (
        <EmptyState
          icon="ListChecks"
          title={t("page.empty.title")}
          body={t("page.empty.body")}
          cta={t("page.empty.cta")}
          onCta={() => scan.mutate()}
        />
      )}
      {repo && items.length > 0 && (
        <div style={s.list}>
          {items.map((candidate) => (
            <ConventionCard
              key={candidate.id}
              candidate={candidate}
              repo={repo}
              disabled={scanning}
              onToggleAccepted={(accepted) => setAccepted.mutate({ id: candidate.id, accepted })}
              onReject={() => reject.mutate(candidate.id)}
            />
          ))}
        </div>
      )}

      {creating && repo && (
        <CreateSkillFromConventionsModal
          repoId={repoId}
          repo={repo}
          conventionIds={acceptedIds(items)}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}

/** 409 from the scan: the repo has no index yet, so the page explains what to do. */
function isNotIndexed(error: Error): boolean {
  return error instanceof ApiError && error.status === 409;
}
