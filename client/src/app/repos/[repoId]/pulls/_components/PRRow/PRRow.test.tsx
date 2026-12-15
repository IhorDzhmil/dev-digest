import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrMeta } from "@/lib/types";
import messages from "../../../../../../../messages/en/prReview.json";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

const usePrReviews = vi.fn();
vi.mock("@/lib/hooks/reviews", () => ({
  usePrReviews: (id: string | null | undefined) => usePrReviews(id),
}));

import { PRRow } from "./PRRow";

beforeEach(() => {
  usePrReviews.mockReset();
  usePrReviews.mockReturnValue({ data: undefined, isLoading: false, isError: false });
});
afterEach(() => {
  cleanup();
  push.mockClear();
});

// score is set so the score cell does not also render a "—" placeholder.
function pr(o: Partial<PrMeta>): PrMeta {
  return {
    id: "pr1",
    number: 482,
    title: "Add rate limiting",
    author: "marisa.koch",
    branch: "feat/rl",
    base: "main",
    head_sha: "a1b2c3d4",
    additions: 10,
    deletions: 2,
    files_count: 1,
    status: "needs_review",
    updated_at: "2026-06-11T18:44:34.000Z",
    score: 80,
    cost_usd: null,
    findings_counts: { CRITICAL: 1, WARNING: 0, SUGGESTION: 0 },
    latest_run_ids: ["r1"],
    ...o,
  } as PrMeta;
}

function renderRow(p: PrMeta) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <PRRow pr={p} repoId="repo1" />
    </NextIntlClientProvider>,
  );
}

describe("AC-C3 PR list COST column", () => {
  it("AC-C3: shows the compact cost of the latest done run", () => {
    renderRow(pr({ cost_usd: 0.012 }));
    expect(screen.getByText("$0.012")).toBeInTheDocument();
  });

  it("AC-C3: a PR without cost data shows '—'", () => {
    renderRow(pr({ cost_usd: null }));
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  });
});

function finding(id: string, severity: string) {
  return {
    id, review_id: "rv", severity, category: "bug", title: `Title ${id}`, file: "a.ts",
    start_line: 1, end_line: 1, rationale: "r", suggestion: null, confidence: 0.9, kind: "finding",
    accepted_at: null, dismissed_at: null,
  };
}
function review(runId: string, agent: string, findings: ReturnType<typeof finding>[]) {
  return { id: `rev-${runId}`, pr_id: "pr1", agent_id: "a", run_id: runId, agent_name: agent, kind: "review", findings };
}

describe("AC-S11 PR list FINDINGS column", () => {
  it("AC-S11: shows compact counters for non-zero levels", () => {
    renderRow(pr({ cost_usd: 0.012, findings_counts: { CRITICAL: 3, WARNING: 0, SUGGESTION: 2 }, latest_run_ids: ["r1"] }));
    const btn = screen.getByTitle("Show findings");
    expect(btn).toHaveTextContent("3");
    expect(btn).toHaveTextContent("2");
  });

  it("AC-S11: findings_counts null shows '—'", () => {
    renderRow(pr({ cost_usd: 0.012, findings_counts: null }));
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByTitle("Show findings")).not.toBeInTheDocument();
  });

  it("AC-S11: all three levels 0 renders an empty cell (no dash, no counters)", () => {
    renderRow(pr({ cost_usd: 0.012, findings_counts: { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 } }));
    expect(screen.queryByText("—")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Show findings")).not.toBeInTheDocument();
  });
});

describe("AC-S12 / AC-S16 findings modal from the PR list", () => {
  const P = { findings_counts: { CRITICAL: 1, WARNING: 1, SUGGESTION: 0 }, latest_run_ids: ["r1", "r2"], cost_usd: 0.01 };

  it("AC-S12: clicking the counters opens the modal and does not navigate", () => {
    renderRow(pr(P));
    fireEvent.click(screen.getByTitle("Show findings"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("AC-S12: clicking the row still navigates", () => {
    renderRow(pr(P));
    fireEvent.click(screen.getByText("Add rate limiting"));
    expect(push).toHaveBeenCalledWith("/repos/repo1/pulls/482");
  });

  it("AC-S16: reviews are not requested before the modal is opened, then requested with pr.id", () => {
    renderRow(pr(P));
    expect(usePrReviews).toHaveBeenCalled();
    for (const call of usePrReviews.mock.calls) expect(call[0]).toBeNull();
    usePrReviews.mockClear();
    fireEvent.click(screen.getByTitle("Show findings"));
    expect(usePrReviews).toHaveBeenCalledWith("pr1");
  });

  it("AC-S16: shows only findings of reviews in latest_run_ids, with agent names", () => {
    usePrReviews.mockReturnValue({
      data: [
        review("r1", "Sec Agent", [finding("a", "CRITICAL")]),
        review("r2", "Style Agent", [finding("b", "WARNING")]),
        review("old", "Old Agent", [finding("z", "CRITICAL")]),
      ],
      isLoading: false,
      isError: false,
    });
    renderRow(pr(P));
    fireEvent.click(screen.getByTitle("Show findings"));
    expect(screen.getByText("2 findings")).toBeInTheDocument();
    expect(screen.getByText("Title a")).toBeInTheDocument();
    expect(screen.getByText("Title b")).toBeInTheDocument();
    expect(screen.queryByText("Title z")).not.toBeInTheDocument();
    expect(screen.getByText("Sec Agent")).toBeInTheDocument();
    expect(screen.getByText("Style Agent")).toBeInTheDocument();
  });

  it("AC-S16: skeleton while loading, error message on failure", () => {
    usePrReviews.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    renderRow(pr(P));
    fireEvent.click(screen.getByTitle("Show findings"));
    expect(screen.getByTestId("findings-modal-skeleton")).toBeInTheDocument();
    cleanup();
    usePrReviews.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderRow(pr(P));
    fireEvent.click(screen.getByTitle("Show findings"));
    expect(screen.getByText("Could not load findings")).toBeInTheDocument();
  });

  it("AC-S12: closing the modal removes it", () => {
    renderRow(pr(P));
    fireEvent.click(screen.getByTitle("Show findings"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
