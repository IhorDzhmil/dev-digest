/* SkillsTab — which skills this agent uses, and in which order. A checkbox links or
   unlinks a skill; every change is saved at once. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Checkbox, ErrorState, Icon, Skeleton, TextInput } from "@devdigest/ui";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { useAgentSkills, useSetAgentSkills } from "@/lib/hooks/agents";
import { useSkills } from "@/lib/hooks/skills";
import { moveItem, splitSkills } from "./helpers";
import { s } from "./styles";

export function SkillsTab({ agentId }: { agentId: string }) {
  const t = useTranslations("agents");
  const skillsQuery = useSkills();
  const linksQuery = useAgentSkills(agentId);
  const save = useSetAgentSkills(agentId);
  const [filter, setFilter] = React.useState("");
  const [dragged, setDragged] = React.useState<number | null>(null);
  const [dropTarget, setDropTarget] = React.useState<number | null>(null);

  // Moving a row in the DOM can drop focus, and the next arrow key would do nothing.
  const handles = React.useRef(new Map<string, HTMLButtonElement>());
  const refocus = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!refocus.current) return;
    handles.current.get(refocus.current)?.focus();
    refocus.current = null;
  });

  if (skillsQuery.isError || linksQuery.isError) {
    return (
      <ErrorState
        body={t("skills.loadError")}
        onRetry={() => {
          void skillsQuery.refetch();
          void linksQuery.refetch();
        }}
      />
    );
  }
  if (!skillsQuery.data || !linksQuery.data) return <Skeleton height={200} />;

  const { linked, others } = splitSkills(skillsQuery.data, linksQuery.data);
  const ids = linked.map((skill) => skill.id);
  const query = filter.trim().toLowerCase();
  const visible = [...linked, ...others].filter((skill) => skill.name.toLowerCase().includes(query));

  const move = (from: number, to: number) => {
    const next = moveItem(ids, from, to);
    if (next !== ids) save.mutate(next);
  };
  const endDrag = () => {
    setDragged(null);
    setDropTarget(null);
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <Badge color="var(--accent)" bg="var(--accent-bg)">
          {t("skills.enabledCount", { linked: linked.length, total: skillsQuery.data.length })}
        </Badge>
        <div style={s.filter}>
          <TextInput
            aria-label={t("skills.filterPlaceholder")}
            value={filter}
            onChange={setFilter}
            placeholder={t("skills.filterPlaceholder")}
          />
        </div>
      </div>
      <p style={s.hint}>{query ? t("skills.orderFiltered") : t("skills.orderHint")}</p>
      {visible.length === 0 && (
        <p style={s.note}>{skillsQuery.data.length === 0 ? t("skills.empty") : t("skills.noMatch")}</p>
      )}
      {visible.map((skill) => {
        const index = ids.indexOf(skill.id);
        const isLinked = index >= 0;
        // The filter hides rows, so a visible position is not the real one.
        const canMove = isLinked && !query;
        return (
          <div
            key={skill.id}
            data-testid="agent-skill"
            style={s.row(isLinked, dropTarget === index && isLinked && dragged !== index)}
            draggable={canMove}
            onDragStart={(e) => {
              // Firefox starts a drag only when some data is set.
              e.dataTransfer?.setData("text/plain", skill.id);
              setDragged(index);
            }}
            onDragOver={(e) => {
              if (dragged === null || !canMove) return;
              e.preventDefault();
              setDropTarget(index);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragged !== null && canMove) move(dragged, index);
              endDrag();
            }}
            onDragEnd={endDrag}
          >
            <button
              type="button"
              ref={(el) => {
                if (el) handles.current.set(skill.id, el);
                else handles.current.delete(skill.id);
              }}
              aria-label={t("skills.reorder", { name: skill.name })}
              disabled={!canMove}
              style={s.handle(canMove)}
              onKeyDown={(e) => {
                const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
                if (!step) return;
                e.preventDefault();
                refocus.current = skill.id;
                move(index, index + step);
              }}
            >
              <Icon.Menu size={14} />
            </button>
            <Checkbox
              checked={isLinked}
              onChange={(on) => save.mutate(on ? [...ids, skill.id] : ids.filter((id) => id !== skill.id))}
              label={
                <span className="mono" style={s.name(isLinked)}>
                  {skill.name}
                </span>
              }
            />
            <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
              {!skill.enabled && (
                <span title={t("skills.disabledHint")}>
                  <Badge>{t("skills.disabled")}</Badge>
                </span>
              )}
              <SkillTypeBadge type={skill.type} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
