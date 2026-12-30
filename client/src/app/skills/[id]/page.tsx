/* Route: /skills/:id?tab= — the editor of one skill. */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { useSkill } from "@/lib/hooks/skills";
import { SkillEditor } from "./_components/SkillEditor";

export default function SkillPage() {
  const t = useTranslations("skills");
  const router = useRouter();
  const search = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const { data: skill, isError, error, refetch } = useSkill(id);

  if (skill) {
    return (
      // key: another skill starts with a fresh draft
      <SkillEditor
        key={skill.id}
        skill={skill}
        tab={search.get("tab") ?? ""}
        onTab={(tab) => router.replace(`/skills/${id}?tab=${tab}`)}
      />
    );
  }
  if (isError) {
    return <ErrorState fullScreen title={t("editor.loadError")} body={error.message} onRetry={() => refetch()} />;
  }
  return <Skeleton height={240} />;
}
