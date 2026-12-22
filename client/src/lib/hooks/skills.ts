/* hooks/skills.ts — React Query hooks for skills (reusable review rules). */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  Skill,
  SkillAgent,
  SkillImportPreview,
  SkillListItem,
  SkillType,
  SkillVersion,
} from "@devdigest/shared";

export function useSkills() {
  return useQuery({ queryKey: ["skills"], queryFn: () => api.get<SkillListItem[]>("/skills") });
}

export function useSkill(id: string) {
  return useQuery({ queryKey: ["skill", id], queryFn: () => api.get<Skill>(`/skills/${id}`) });
}

export function useSkillAgents(id: string) {
  return useQuery({
    queryKey: ["skill-agents", id],
    queryFn: () => api.get<SkillAgent[]>(`/skills/${id}/agents`),
  });
}

export function useSkillVersions(id: string) {
  return useQuery({
    queryKey: ["skill-versions", id],
    queryFn: () => api.get<SkillVersion[]>(`/skills/${id}/versions`),
  });
}

export interface CreateSkillInput {
  name: string;
  description: string;
  type: SkillType;
  body: string;
  source: "manual" | "imported_file";
}

export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => api.post<Skill>("/skills", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["skills"] }),
  });
}

export type SkillPatch = Partial<Pick<Skill, "name" | "description" | "type" | "body" | "enabled">> & {
  message?: string;
};

/** After a save or a restore: the returned skill is current, its history is not. */
function useSkillSaved() {
  const qc = useQueryClient();
  return (skill: Skill) => {
    qc.setQueryData(["skill", skill.id], skill);
    qc.invalidateQueries({ queryKey: ["skills"] });
    qc.invalidateQueries({ queryKey: ["skill-versions", skill.id] });
  };
}

export function useUpdateSkill() {
  const onSuccess = useSkillSaved();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: SkillPatch }) => api.put<Skill>(`/skills/${id}`, patch),
    onSuccess,
  });
}

export function useRestoreSkillVersion() {
  const onSuccess = useSkillSaved();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      api.post<Skill>(`/skills/${id}/versions/${version}/restore`),
    onSuccess,
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: (_data, id) => {
      for (const key of ["skills", "agents", "agent-skills"]) qc.invalidateQueries({ queryKey: [key] });
      // Only inactive: the open page would refetch a deleted skill before it navigates away.
      for (const key of ["skill", "skill-agents", "skill-versions"]) {
        qc.removeQueries({ queryKey: [key, id], type: "inactive" });
      }
    },
  });
}

/** Upload a .md / .zip file and get what it would create. Nothing is saved. */
export function usePreviewSkillImport() {
  return useMutation({
    mutationFn: async (file: File) =>
      api.post<SkillImportPreview>("/skills/import/preview", {
        filename: file.name,
        content_base64: await toBase64(file),
      }),
  });
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}
