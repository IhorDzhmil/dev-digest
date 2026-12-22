/* Route: /skills — no skill selected yet. The list is in the layout. */
"use client";

import { useTranslations } from "next-intl";
import { EmptyState } from "@devdigest/ui";

export default function SkillsPage() {
  const t = useTranslations("skills");
  return <EmptyState icon="Sparkles" title={t("page.selectPrompt.title")} body={t("page.selectPrompt.body")} />;
}
