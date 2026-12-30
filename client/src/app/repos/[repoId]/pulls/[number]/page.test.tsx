import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { loadMessages } from "@/i18n/request";
import { RepoProvider } from "@/lib/repo-context";
import PRDetailPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useParams: () => ({ repoId: "r1", number: "7" }),
  usePathname: () => "/repos/r1/pulls/7",
  useSearchParams: () => new URLSearchParams("tab=overview"),
}));

const PR = {
  id: "p1",
  number: 7,
  title: "Add retries",
  author: "octocat",
  branch: "feat",
  base: "main",
  additions: 1,
  deletions: 0,
  files_count: 0,
  status: "open",
  body: "PR description",
  files: [],
  commits: [],
  head_sha: "abc",
};
const REVIEW = { id: "rev1", run_id: "run1", agent_name: "Reviewer", findings: [{ id: "f1", kind: "finding" }] };

type Reply = { status?: number; body: unknown };
let replies: Record<string, Reply>;
let requests: string[];

beforeEach(() => {
  requests = [];
  replies = {
    "/repos": { body: [{ id: "r1", full_name: "acme/api", default_branch: "main" }] },
    "/repos/r1/pulls": { body: [PR] },
    "/pulls/p1": { body: PR },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      requests.push(path);
      const reply = replies[path] ?? { body: [] };
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  return render(
    <NextIntlClientProvider locale="en" messages={loadMessages("en")}>
      <QueryClientProvider client={qc}>
        <RepoProvider>
          <PRDetailPage />
        </RepoProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe("PR detail page", () => {
  it("shows the findings of a run that finishes while another tab is open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    replies["/pulls/p1/runs/active"] = { body: [{ run_id: "run1", agent_id: "a1", agent_name: "Reviewer", ran_at: null }] };
    renderPage();
    const tab = await screen.findByRole("button", { name: /Agent runs/ });
    await waitFor(() => expect(requests).toContain("/pulls/p1/runs/active"));
    expect(tab).toHaveTextContent(/^Agent runs$/);

    replies["/pulls/p1/runs/active"] = { body: [] };
    replies["/pulls/p1/reviews"] = { body: [REVIEW] };
    requests = [];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });

    await waitFor(() => expect(tab).toHaveTextContent("Agent runs1"));
    expect(requests).toContain("/pulls/p1/runs");
  });

  it("shows the pull list error and recovers on retry", async () => {
    replies["/repos/r1/pulls"] = { status: 500, body: { error: { message: "GitHub sync failed" } } };
    renderPage();

    expect(await screen.findByText("GitHub sync failed")).toBeInTheDocument();

    replies["/repos/r1/pulls"] = { body: [PR] };
    fireEvent.click(screen.getByRole("button", { name: /retry|try again/i }));

    expect(await screen.findByText("PR description")).toBeInTheDocument();
    expect(requests).not.toContain("/pulls/null");
  });
});
