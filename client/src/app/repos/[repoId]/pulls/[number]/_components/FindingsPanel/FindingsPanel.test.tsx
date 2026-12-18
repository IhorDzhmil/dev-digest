import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { FindingsPanel } from "./FindingsPanel";

afterEach(cleanup);

const FINDINGS: FindingRecord[] = [
  {
    id: "f1",
    severity: "CRITICAL",
    category: "security",
    title: "Hardcoded secret",
    file: "src/config.ts",
    start_line: 11,
    end_line: 11,
    rationale: "A secret is committed.",
    suggestion: null,
    confidence: 0.95,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
  },
];

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("FindingsPanel (smoke)", () => {
  it("renders the toolbar + a finding card", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);
    expect(screen.getByText("Hide low confidence")).toBeInTheDocument();
    expect(screen.getByText("Hardcoded secret")).toBeInTheDocument();
  });

  it("shows the empty state when nothing matches", () => {
    renderWithIntl(<FindingsPanel findings={[]} prId="pr1" />);
    expect(screen.getByText("No findings match")).toBeInTheDocument();
  });
});

function mk(id: string, severity: FindingRecord["severity"], confidence = 0.95): FindingRecord {
  return { ...FINDINGS[0]!, id, severity, title: `T-${id}`, confidence };
}

const MIXED: FindingRecord[] = [
  mk("c1", "CRITICAL"),
  mk("c2", "CRITICAL", 0.3),
  mk("w1", "WARNING"),
  mk("w2", "WARNING"),
  mk("w3", "WARNING"),
  mk("s1", "SUGGESTION", 0.3),
];

const btn = (name: RegExp) => screen.getByRole("button", { name });

describe("FindingsPanel — severity counters + filter", () => {
  it("AC-S2 toolbar shows labelled counters matching the list", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    expect(btn(/^Critical/)).toHaveTextContent("2");
    expect(btn(/^Warning/)).toHaveTextContent("3");
    expect(btn(/^Suggestion/)).toHaveTextContent("1");
  });

  it("AC-S2 counters respect hide-low", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(screen.getByRole("switch"));
    expect(btn(/^Critical/)).toHaveTextContent("1");
    expect(btn(/^Warning/)).toHaveTextContent("3");
    expect(screen.queryByRole("button", { name: /^Suggestion/ })).not.toBeInTheDocument();
  });

  it("AC-S3 clicking a level shows only that level; clicking another switches", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(btn(/^Warning/));
    expect(screen.getByText("T-w1")).toBeInTheDocument();
    expect(screen.queryByText("T-c1")).not.toBeInTheDocument();
    expect(screen.queryByText("T-s1")).not.toBeInTheDocument();
    fireEvent.click(btn(/^Critical/));
    expect(screen.getByText("T-c1")).toBeInTheDocument();
    expect(screen.queryByText("T-w1")).not.toBeInTheDocument();
    expect(btn(/^Critical/)).toHaveAttribute("aria-pressed", "true");
    expect(btn(/^Warning/)).toHaveAttribute("aria-pressed", "false");
    // inactive levels keep real numbers
    expect(btn(/^Warning/)).toHaveTextContent("3");
  });

  it("AC-S4 clicking the active level again restores the full list, no clear button", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(btn(/^Warning/));
    fireEvent.click(btn(/^Warning/));
    for (const id of ["c1", "c2", "w1", "w3", "s1"]) expect(screen.getByText(`T-${id}`)).toBeInTheDocument();
    expect(btn(/^Warning/)).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: /clear/i })).not.toBeInTheDocument();
  });

  it("AC-S5 the active counter shows the shown list length", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(btn(/^Warning/));
    expect(btn(/^Warning/)).toHaveAttribute("aria-pressed", "true");
    expect(btn(/^Warning/)).toHaveTextContent("3");
    expect(screen.getAllByText(/^T-w/)).toHaveLength(3);
  });

  it("AC-S10 hide-low drops the active level to 0 -> filter removed", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(btn(/^Suggestion/));
    expect(screen.queryByText("T-c1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByText("T-c1")).toBeInTheDocument();
    expect(screen.getByText("T-w1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Suggestion/ })).not.toBeInTheDocument();
  });

  it("AC-S10 hide-low keeps the filter when the active level still has findings", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(btn(/^Critical/));
    expect(screen.getByText("T-c2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByText("T-c1")).toBeInTheDocument();
    expect(screen.queryByText("T-c2")).not.toBeInTheDocument();
    expect(screen.queryByText("T-w1")).not.toBeInTheDocument();
    expect(btn(/^Critical/)).toHaveAttribute("aria-pressed", "true");
  });

  it("AC-S6 no counters when there are no findings", () => {
    renderWithIntl(<FindingsPanel findings={[]} prId="pr1" />);
    expect(screen.queryByRole("button", { name: /^(Critical|Warning|Suggestion)/ })).not.toBeInTheDocument();
  });
});
