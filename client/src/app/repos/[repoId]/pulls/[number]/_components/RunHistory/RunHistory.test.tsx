/**
 * RunHistory — the badge must reflect the review OUTCOME, not the run lifecycle.
 * Regression guard for the "green ✓ done on a run that found 5 blockers" bug:
 * a settled run is colored/labelled by its denormalized blocker/finding counts,
 * and shows the review score ring.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunSummary } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";
import { RunHistory } from "./RunHistory";
import type { SeverityCounts } from "@/components/severity-counters";

afterEach(cleanup);

function run(o: Partial<RunSummary>): RunSummary {
  return {
    run_id: "run-1",
    agent_id: "a1",
    agent_name: "Security Reviewer",
    provider: "openrouter",
    model: "deepseek/deepseek-v4-flash",
    status: "done",
    error: null,
    duration_ms: 1000,
    tokens_in: 100,
    tokens_out: 50,
    findings_count: 0,
    grounding: "0/0 passed",
    ran_at: "2026-06-11T18:44:34.000Z",
    score: null,
    blockers: null,
    cost_usd: null,
    ...o,
  };
}

function renderRuns(
  runs: RunSummary[],
  severityCounts?: Record<string, SeverityCounts>,
  onOpenFindings?: (runId: string) => void,
) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <RunHistory runs={runs} onOpenTrace={() => {}} severityCounts={severityCounts} onOpenFindings={onOpenFindings} />
    </NextIntlClientProvider>,
  );
}

describe("RunHistory — outcome badge", () => {
  it("a done run WITH blockers reads 'rejected' (never green 'done') + shows the score ring", () => {
    renderRuns([run({ status: "done", findings_count: 5, blockers: 5, score: 0 })]);
    expect(screen.getByText("rejected")).toBeInTheDocument();
    expect(screen.queryByText("done")).not.toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument(); // CircularScore renders the number
    expect(screen.getByText(/5 blockers/)).toBeInTheDocument();
  });

  it("a clean done run reads 'approved'", () => {
    renderRuns([run({ status: "done", findings_count: 0, blockers: 0, score: 95 })]);
    expect(screen.getByText("approved")).toBeInTheDocument();
    expect(screen.getByText("95")).toBeInTheDocument();
  });

  it("a done run with non-blocking findings reads 'reviewed'", () => {
    renderRuns([run({ status: "done", findings_count: 3, blockers: 0, score: 72 })]);
    expect(screen.getByText("reviewed")).toBeInTheDocument();
    expect(screen.queryByText(/blockers/)).not.toBeInTheDocument();
  });

  it("a failed run reads 'error'", () => {
    renderRuns([run({ status: "failed", error: "boom", score: null, blockers: null })]);
    expect(screen.getByText("error")).toBeInTheDocument();
  });

  it("a running run reads 'running'", () => {
    renderRuns([run({ status: "running", score: null, blockers: null })]);
    expect(screen.getByText("running")).toBeInTheDocument();
  });
});

describe("AC-C4 — timeline cost line", () => {
  it("AC-C4: a done run shows the full cost badge '9,119 tok · $0.0013'", () => {
    renderRuns([run({ status: "done", tokens_in: 9000, tokens_out: 119, cost_usd: 0.0013, score: 90, blockers: 0 })]);
    expect(screen.getByText("9,119 tok · $0.0013")).toBeInTheDocument();
  });

  it("AC-C4: a done run with cost_usd null shows '—' next to its tokens", () => {
    renderRuns([run({ status: "done", tokens_in: 9000, tokens_out: 119, cost_usd: null, score: 90, blockers: 0 })]);
    expect(screen.getByText(/9,119 tok · —/)).toBeInTheDocument();
  });

  it("AC-C4: a failed run shows no cost badge", () => {
    renderRuns([run({ status: "failed", error: "boom", cost_usd: null, tokens_in: 9000, tokens_out: 119 })]);
    expect(screen.queryByText(/tok ·/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  });

  it("AC-C4: a running run shows no cost badge", () => {
    renderRuns([run({ status: "running", cost_usd: 0.0013, tokens_in: 9000, tokens_out: 119 })]);
    expect(screen.queryByText(/tok ·/)).not.toBeInTheDocument();
  });

  it("AC-C4: a cancelled run shows no cost badge", () => {
    renderRuns([run({ status: "cancelled", cost_usd: 0.0013, tokens_in: 9000, tokens_out: 119 })]);
    expect(screen.queryByText(/tok ·/)).not.toBeInTheDocument();
  });
});

describe("severity counters on the timeline", () => {
  it("AC-S7 a done run with counts shows compact counters (no labels) and keeps blockers", () => {
    renderRuns(
      [run({ run_id: "r1", status: "done", findings_count: 10, blockers: 2, score: 50 })],
      { r1: { CRITICAL: 3, WARNING: 5, SUGGESTION: 2 } },
    );
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.queryByText("Critical")).not.toBeInTheDocument();
    expect(screen.queryByText(/finding\(s\)/)).not.toBeInTheDocument();
    expect(screen.getByText(/2 blockers/)).toBeInTheDocument();
  });

  it("AC-S7 a done run without a matching review shows no counters and today's text", () => {
    renderRuns(
      [run({ run_id: "r2", status: "done", findings_count: 4, blockers: 0, score: 70 })],
      { other: { CRITICAL: 1, WARNING: 1, SUGGESTION: 1 } },
    );
    expect(screen.getByText(/4 finding\(s\)/)).toBeInTheDocument();
  });

  it("AC-S7 running / failed runs show no counters", () => {
    renderRuns(
      [run({ run_id: "r3", status: "running" }), run({ run_id: "r4", status: "failed", error: "x" })],
      { r3: { CRITICAL: 1, WARNING: 0, SUGGESTION: 0 }, r4: { CRITICAL: 1, WARNING: 0, SUGGESTION: 0 } },
    );
    expect(screen.queryByText("1")).not.toBeInTheDocument();
  });

  it("AC-S6 a done run with 0 findings shows no counters and no '0 finding(s)' text", () => {
    renderRuns(
      [run({ run_id: "r5", status: "done", findings_count: 0, blockers: 0, score: 95 })],
      { r5: { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 } },
    );
    expect(screen.queryByText(/finding\(s\)/)).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("AC-S6 zero levels of a run are not rendered", () => {
    renderRuns(
      [run({ run_id: "r6", status: "done", findings_count: 4, blockers: 0, score: 70 })],
      { r6: { CRITICAL: 0, WARNING: 4, SUGGESTION: 0 } },
    );
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
});

describe("AC-S13 — open the findings modal from the timeline", () => {
  it("AC-S13: clicking the counters of a done run calls onOpenFindings(runId)", () => {
    const onOpen = vi.fn();
    renderRuns(
      [run({ run_id: "r1", status: "done", findings_count: 3, blockers: 0, score: 50 })],
      { r1: { CRITICAL: 1, WARNING: 2, SUGGESTION: 0 } },
      onOpen,
    );
    fireEvent.click(screen.getByRole("button", { name: /show findings|1.*2/i }));
    expect(onOpen).toHaveBeenCalledWith("r1");
  });

  it("AC-S13: without onOpenFindings the counters are not a button", () => {
    renderRuns(
      [run({ run_id: "r1", status: "done", findings_count: 3, blockers: 0, score: 50 })],
      { r1: { CRITICAL: 1, WARNING: 2, SUGGESTION: 0 } },
    );
    expect(screen.queryByTitle("Show findings")).not.toBeInTheDocument();
  });

  it("AC-S13: a done run with 0 findings has no clickable counters", () => {
    renderRuns(
      [run({ run_id: "r1", status: "done", findings_count: 0, blockers: 0, score: 90 })],
      { r1: { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 } },
      vi.fn(),
    );
    expect(screen.queryByTitle("Show findings")).not.toBeInTheDocument();
  });
});
