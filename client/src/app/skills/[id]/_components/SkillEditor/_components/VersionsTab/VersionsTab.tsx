"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { Skill, SkillVersion } from "@devdigest/shared";
import { formatDateTime } from "@/lib/format-date";
import { useRestoreSkillVersion, useSkillVersions } from "@/lib/hooks/skills";
import { countChanges, diffLines } from "./helpers";
import { s } from "./styles";

const SIGN = { same: " ", added: "+", removed: "-" } as const;

export function VersionsTab({ skill, onRestored }: { skill: Skill; onRestored: () => void }) {
  const t = useTranslations("skills");
  const { data: versions, isError, refetch } = useSkillVersions(skill.id);
  const restore = useRestoreSkillVersion();
  const [openDiff, setOpenDiff] = React.useState<number | null>(null);

  // Captions compare every version with the previous one, so compute them once per load.
  const captions = React.useMemo(
    () =>
      (versions ?? []).map((version, i, all) => {
        const previous = all[i + 1];
        if (version.message) return version.message;
        if (!previous) return t("versions.initial");
        return t("versions.lines", countChanges(diffLines(previous.body, version.body)));
      }),
    [versions, t],
  );

  if (isError) return <ErrorState body={t("versions.loadError")} onRetry={() => refetch()} />;
  if (!versions) return <Skeleton height={160} />;

  const restoreVersion = ({ version }: SkillVersion) => {
    if (!window.confirm(t("versions.confirmRestore", { version }))) return;
    restore.mutate(
      { id: skill.id, version },
      {
        onSuccess: () => {
          setOpenDiff(null);
          onRestored();
        },
      },
    );
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("versions.title")}</h2>
        <Badge>{t("versions.count", { count: versions.length })}</Badge>
      </div>
      <p style={s.subtitle}>{t("versions.subtitle")}</p>
      {versions.map((version, i) => (
        <div key={version.version} style={s.item} data-testid="skill-version">
          <div style={s.row}>
            <Badge mono>{t("editor.version", { version: version.version })}</Badge>
            <div style={s.text}>
              <div style={s.caption}>{captions[i]}</div>
              <div style={s.date}>{formatDateTime(version.created_at)}</div>
            </div>
            {i === 0 ? (
              <Badge color="var(--ok)" bg="var(--ok-bg)" dot>
                {t("versions.current")}
              </Badge>
            ) : (
              <>
                <Button
                  size="sm"
                  kind="ghost"
                  icon="Eye"
                  onClick={() => setOpenDiff(openDiff === version.version ? null : version.version)}
                >
                  {openDiff === version.version ? t("versions.hideDiff") : t("versions.diff")}
                </Button>
                <Button size="sm" icon="History" disabled={restore.isPending} onClick={() => restoreVersion(version)}>
                  {t("versions.restore")}
                </Button>
              </>
            )}
          </div>
          {openDiff === version.version && (
            <div style={s.diff}>
              <div style={s.diffTitle}>
                {t("versions.diffTitle", { from: version.version, to: versions[0]!.version })}
              </div>
              <pre className="mono" style={s.diffBody}>
                {diffLines(version.body, versions[0]!.body).map((line, n) => (
                  <div key={n} style={s.line(line.kind)}>
                    {SIGN[line.kind]} {line.text}
                  </div>
                ))}
              </pre>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
