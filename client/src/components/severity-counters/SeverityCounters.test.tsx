import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../messages/en/prReview.json";
import { SeverityCounters as Bare } from "./SeverityCounters";

// Wrapper fix: component uses useTranslations (spec i18n tooltip), so it needs the provider.
const SeverityCounters = (props: React.ComponentProps<typeof Bare>) => (
  <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
    <Bare {...props} />
  </NextIntlClientProvider>
);

afterEach(cleanup);

const COUNTS = { CRITICAL: 3, WARNING: 5, SUGGESTION: 2 };

describe("SeverityCounters", () => {
  it("AC-S5 marks only the active counter aria-pressed and highlights it with SEV colors", () => {
    render(<SeverityCounters counts={COUNTS} variant="interactive" active="WARNING" onSelect={() => {}} />);
    const warn = screen.getByRole("button", { name: /Warning/ });
    const crit = screen.getByRole("button", { name: /Critical/ });
    const sugg = screen.getByRole("button", { name: /Suggestion/ });
    expect(warn).toHaveAttribute("aria-pressed", "true");
    expect(crit).toHaveAttribute("aria-pressed", "false");
    expect(sugg).toHaveAttribute("aria-pressed", "false");
    expect(warn.style.backgroundColor).toBe("var(--warn-bg)");
    expect(warn.style.borderColor).toBe("var(--warn)");
  });

  it("AC-S5 dims the other counters while one is active, none when no filter", () => {
    const { rerender } = render(
      <SeverityCounters counts={COUNTS} variant="interactive" active="WARNING" onSelect={() => {}} />,
    );
    const op = (name: RegExp) => Number(screen.getByRole("button", { name }).style.opacity || 1);
    expect(op(/Critical/)).toBeLessThan(1);
    expect(op(/Suggestion/)).toBeLessThan(1);
    expect(op(/Warning/)).toBe(1);
    rerender(<SeverityCounters counts={COUNTS} variant="interactive" active={null} onSelect={() => {}} />);
    expect(op(/Critical/)).toBe(1);
    expect(op(/Warning/)).toBe(1);
    expect(op(/Suggestion/)).toBe(1);
  });

  it("AC-S3 calls onSelect with the clicked level", () => {
    const onSelect = vi.fn();
    render(<SeverityCounters counts={COUNTS} variant="interactive" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /Critical/ }));
    expect(onSelect).toHaveBeenCalledWith("CRITICAL");
  });

  it("AC-S2 interactive renders label and number per level", () => {
    render(<SeverityCounters counts={COUNTS} variant="interactive" onSelect={() => {}} />);
    expect(screen.getByRole("button", { name: "Critical 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Warning 5" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Suggestion 2" })).toBeInTheDocument();
  });

  it("AC-S6 does not render levels with 0 findings", () => {
    render(<SeverityCounters counts={{ CRITICAL: 0, WARNING: 4, SUGGESTION: 0 }} variant="interactive" onSelect={() => {}} />);
    expect(screen.queryByText("Critical")).not.toBeInTheDocument();
    expect(screen.queryByText("Suggestion")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("AC-S6 renders nothing when all levels are 0", () => {
    const { container } = render(
      <SeverityCounters counts={{ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 }} variant="interactive" onSelect={() => {}} />,
    );
    expect(container).toBeEmptyDOMElement();
    const c2 = render(<SeverityCounters counts={{ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 }} variant="compact" />);
    expect(c2.container).toBeEmptyDOMElement();
  });

  it("AC-S7 compact variant shows numbers without labels or buttons", () => {
    render(<SeverityCounters counts={COUNTS} variant="compact" />);
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.queryByText("Critical")).not.toBeInTheDocument();
    expect(screen.queryByText("Warning")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("AC-S12 compact with onClick renders one button with the open-findings tooltip; click calls it", () => {
    const onClick = vi.fn();
    render(<SeverityCounters counts={COUNTS} variant="compact" onClick={onClick} />);
    const btn = screen.getByRole("button");
    expect(btn).toHaveAttribute("title", "Show findings");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("AC-S12 compact with onClick but all zeros renders nothing (not clickable)", () => {
    const { container } = render(
      <SeverityCounters counts={{ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 }} variant="compact" onClick={() => {}} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
