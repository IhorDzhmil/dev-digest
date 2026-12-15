import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../messages/en/prReview.json";
import { FindingsModal } from "./FindingsModal";

afterEach(cleanup);

function f(id: string, severity: FindingRecord["severity"], o: Partial<FindingRecord> = {}): FindingRecord {
  return {
    id,
    review_id: "rv1",
    severity,
    category: "bug",
    title: `Title ${id}`,
    file: `src/${id}.ts`,
    start_line: 10,
    end_line: 11,
    rationale: `Rationale ${id}`,
    suggestion: null,
    confidence: 0.95,
    kind: "finding",
    accepted_at: null,
    dismissed_at: null,
    ...o,
  } as FindingRecord;
}

const ITEMS = [
  { finding: f("s1", "SUGGESTION"), agentName: "Style Agent" },
  { finding: f("c1", "CRITICAL", { file: "src/auth.ts", start_line: 42 }), agentName: "Security Agent" },
  { finding: f("w1", "WARNING", { dismissed_at: "2026-01-01T00:00:00Z" }), agentName: null },
  { finding: f("c2", "CRITICAL"), agentName: "Style Agent" },
];

function renderModal(p: Partial<React.ComponentProps<typeof FindingsModal>> = {}) {
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <FindingsModal items={ITEMS} onClose={onClose} {...p} />
    </NextIntlClientProvider>,
  );
  return { onClose };
}

describe("FindingsModal", () => {
  it("AC-S14: header shows 'N findings' (singular for one)", () => {
    renderModal();
    expect(screen.getByText("4 findings")).toBeInTheDocument();
    cleanup();
    renderModal({ items: [ITEMS[0]!] });
    expect(screen.getByText("1 finding")).toBeInTheDocument();
  });

  it("AC-S14: one list sorted Critical -> Warning -> Suggestion across agents", () => {
    renderModal();
    const titles = screen.getAllByText(/^Title /).map((e) => e.textContent);
    expect(titles).toEqual(["Title c1", "Title c2", "Title w1", "Title s1"]);
  });

  it("AC-S14: a row shows category, file:line, confidence, agent name and rationale", () => {
    renderModal();
    const row = screen.getByText("Title c1").closest("[data-testid='finding-row']") as HTMLElement;
    expect(row).not.toBeNull();
    expect(within(row).getByText("src/auth.ts:42")).toBeInTheDocument();
    expect(within(row).getByText("95% conf")).toBeInTheDocument();
    expect(within(row).getByText("Security Agent")).toBeInTheDocument();
    expect(within(row).getByText("Rationale c1")).toBeInTheDocument();
    expect(within(row).getByText(/bug/i)).toBeInTheDocument();
  });

  it("AC-S14: agent name is omitted when null; dismissed findings are listed", () => {
    renderModal();
    const row = screen.getByText("Title w1").closest("[data-testid='finding-row']") as HTMLElement;
    expect(row).not.toBeNull();
    expect(within(row).queryByText(/Agent/)).not.toBeInTheDocument();
  });

  it("AC-S15: clicking a row does nothing", () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByText("Title c1"));
    fireEvent.click(screen.getByText("src/auth.ts:42"));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("4 findings")).toBeInTheDocument();
  });

  it("AC-S15: closes via the close button, the backdrop and Esc", () => {
    const a = renderModal();
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(a.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const b = renderModal();
    fireEvent.click(screen.getByRole("dialog").previousElementSibling as HTMLElement);
    expect(b.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const c = renderModal();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(c.onClose).toHaveBeenCalledTimes(1);
  });

  it("AC-S16: shows a skeleton while loading", () => {
    renderModal({ items: undefined, loading: true });
    expect(screen.getByTestId("findings-modal-skeleton")).toBeInTheDocument();
    expect(screen.queryByText(/^Title /)).not.toBeInTheDocument();
  });

  it("AC-S16: shows the load error message on failure", () => {
    renderModal({ items: undefined, error: true });
    expect(screen.getByText("Could not load findings")).toBeInTheDocument();
  });
});
