/* SkillsLayout — the list on the left stays mounted (search, scroll) while the
   skill on the right changes. */
"use client";

import React from "react";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { SkillsSidebar } from "../SkillsSidebar";
import { UnsavedContext } from "./unsaved";
import { s } from "./styles";

export function SkillsLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const { id } = useParams<{ id?: string }>();
  const unsaved = React.useRef(false);

  const open = (nextId: string) => {
    if (nextId === id) return;
    if (unsaved.current && !window.confirm(t("page.discard"))) return;
    router.push(`/skills/${nextId}?tab=config`);
  };

  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills"), href: "/skills" }]}>
      <div style={s.layout}>
        <SkillsSidebar activeId={id} onOpen={open} onActiveDeleted={() => router.push("/skills")} />
        <div style={s.main}>
          <UnsavedContext.Provider value={unsaved}>{children}</UnsavedContext.Provider>
        </div>
      </div>
    </AppShell>
  );
}
