"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ProgressBar } from "@devdigest/ui";
import type { ConventionCandidate, Repo } from "@devdigest/shared";
import { evidenceLabel, evidenceUrl } from "../../helpers";
import { s } from "./styles";

export function ConventionCard({
  candidate,
  repo,
  onToggleAccepted,
  onReject,
  disabled = false,
}: {
  candidate: ConventionCandidate;
  repo: Repo;
  onToggleAccepted: (next: boolean) => void;
  onReject: () => void;
  disabled?: boolean;
}) {
  const t = useTranslations("conventions");
  const percent = Math.round(candidate.confidence * 100);

  return (
    <article style={s.card(candidate.accepted)}>
      <div style={s.head}>
        <div style={s.main}>
          <div style={s.rule}>{candidate.rule}</div>
          {candidate.category && (
            <div>
              <Badge mono>{candidate.category}</Badge>
            </div>
          )}
          <div style={s.evidence}>
            <a href={evidenceUrl(repo, candidate)} target="_blank" rel="noopener noreferrer" style={s.link}>
              {evidenceLabel(candidate)}
            </a>
            <pre style={s.snippet}>{candidate.evidence_snippet}</pre>
          </div>
          <div style={s.confidence}>
            <div style={s.confidenceBar}>
              <ProgressBar value={percent} />
            </div>
            <span className="tnum">{t("card.confidence", { percent })}</span>
          </div>
        </div>
        <div style={s.actions}>
          <Button
            kind={candidate.accepted ? "primary" : "secondary"}
            icon="Check"
            aria-pressed={candidate.accepted}
            disabled={disabled}
            onClick={() => onToggleAccepted(!candidate.accepted)}
          >
            {t("card.accept")}
          </Button>
          <Button kind="ghost" icon="X" disabled={disabled} onClick={onReject}>
            {t("card.reject")}
          </Button>
          {candidate.accepted && <Badge color="var(--ok)">{t("card.accepted")}</Badge>}
        </div>
      </div>
    </article>
  );
}
