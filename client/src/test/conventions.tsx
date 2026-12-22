import React from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import type { ConventionCandidate, Repo } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import conventions from "../../messages/en/conventions.json";
import skills from "../../messages/en/skills.json";

export { stubApi, writes, type ApiCall } from "./skills";

export function makeCandidate(patch: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id: "c1",
    rule: "Throw NotFoundError when a record is missing",
    category: "errors",
    evidence_path: "src/users.ts",
    evidence_snippet: 'if (!user) throw new NotFoundError("User not found");',
    evidence_start_line: 3,
    evidence_end_line: 5,
    commit_sha: "abc123",
    confidence: 0.92,
    accepted: false,
    created_at: "2026-12-21T10:00:00.000Z",
    ...patch,
  };
}

export function makeRepo(patch: Partial<Repo> = {}): Repo {
  return {
    id: "r1",
    workspace_id: "w1",
    owner: "acme",
    name: "api",
    full_name: "acme/api",
    default_branch: "main",
    clone_path: "/clones/acme/api",
    last_polled_at: null,
    created_by: null,
    ...patch,
  };
}

type Messages = AbstractIntlMessages;

/** Every string value gets `mark` in front, so a test can tell a message from a hard-coded text. */
export function markMessages(messages: Messages, mark: string): Messages {
  return Object.fromEntries(
    Object.entries(messages).map(([key, value]) => [
      key,
      typeof value === "string" ? mark + value : markMessages(value as Messages, mark),
    ]),
  );
}

export function renderConventions(ui: React.ReactElement, opts: { conventions?: Messages } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const messages = { conventions: opts.conventions ?? conventions, skills };
  const wrap = (node: React.ReactElement) => (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={qc}>
        <ToastProvider>{node}</ToastProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  const view = render(wrap(ui));
  return { qc, rerender: (node: React.ReactElement) => view.rerender(wrap(node)) };
}
