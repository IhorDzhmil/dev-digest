"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import { s } from "./styles";

type Level = "CRITICAL" | "WARNING" | "SUGGESTION";
const LEVELS: Level[] = ["CRITICAL", "WARNING", "SUGGESTION"];

export function SeverityCounters({
  counts,
  variant,
  active = null,
  onSelect,
}: {
  counts: Record<Level, number>;
  variant: "compact" | "interactive";
  active?: Level | null;
  onSelect?: (s: Level) => void;
}) {
  const t = useTranslations("prReview");
  const shown = LEVELS.filter((l) => counts[l] > 0);
  if (shown.length === 0) return null;

  return (
    <span style={s.group}>
      {shown.map((l) => {
        const sev = SEV[l];
        const I = Icon[sev.icon];
        if (variant === "compact") {
          return (
            <span key={l} style={{ ...s.compactItem, color: sev.c }}>
              <I size={13} />
              {counts[l]}
            </span>
          );
        }
        const isActive = active === l;
        const dimmed = active != null && !isActive;
        return (
          <button
            key={l}
            type="button"
            aria-pressed={isActive}
            title={t("panel.filterBySeverity", { label: sev.label })}
            onClick={() => onSelect?.(l)}
            style={{
              ...s.button,
              color: sev.c,
              opacity: dimmed ? 0.45 : 1,
              ...(isActive ? { backgroundColor: sev.bg, borderColor: sev.c } : {}),
            }}
          >
            <I size={13} />
            <span>{sev.label}</span>
            <span>{counts[l]}</span>
          </button>
        );
      })}
    </span>
  );
}
