import React from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { vi } from "vitest";
import type { SkillListItem } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import agents from "../../messages/en/agents.json";
import skills from "../../messages/en/skills.json";

export function makeSkill(patch: Partial<SkillListItem> = {}): SkillListItem {
  return {
    id: "s1",
    name: "edge-cases",
    description: "Check boundaries",
    type: "custom",
    source: "manual",
    body: "# Edge cases\nCheck null.",
    enabled: true,
    version: 1,
    evidence_files: null,
    vetted_at: null,
    agent_count: 0,
    ...patch,
  };
}

export interface ApiCall {
  method: string;
  path: string;
  body: unknown;
}

/** Stub `fetch`. `answer` returns the JSON body, or a Response for errors. Returns the recorded calls. */
export function stubApi(answer: (call: ApiCall) => unknown): ApiCall[] {
  const calls: ApiCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const call: ApiCall = {
        method: init?.method ?? "GET",
        path: new URL(url).pathname,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      const result = await answer(call);
      return result instanceof Response ? result : new Response(JSON.stringify(result));
    }),
  );
  return calls;
}

export const writes = (calls: ApiCall[]) => calls.filter((call) => call.method !== "GET");

export function renderSkills(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (node: React.ReactElement) => (
    <NextIntlClientProvider locale="en" messages={{ agents, skills }}>
      <QueryClientProvider client={qc}>
        <ToastProvider>{node}</ToastProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  const view = render(wrap(ui));
  return { rerender: (node: React.ReactElement) => view.rerender(wrap(node)) };
}
