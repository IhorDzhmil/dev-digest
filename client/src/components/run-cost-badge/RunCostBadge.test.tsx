import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { RunCostBadge } from "./RunCostBadge";
import { formatUsd } from "./helpers";

afterEach(cleanup);

describe("AC-C1 formatUsd", () => {
  it.each([
    [null, "—"],
    [undefined, "—"],
    [0, "$0.00"],
    [0.0013, "$0.0013"],
    [0.00005, "$0.0001"],
    [0.012, "$0.012"],
    [0.06, "$0.060"],
    [0.5, "$0.500"],
    [1, "$1.00"],
    [2.345, "$2.35"],
  ])("AC-C1: formatUsd(%s) → %s", (cost, expected) => {
    expect(formatUsd(cost)).toBe(expected);
  });

  it("AC-C1: non-finite cost is unknown (—), not $NaN", () => {
    expect(formatUsd(Number.NaN)).toBe("—");
  });
});

describe("AC-C2 RunCostBadge", () => {
  it("AC-C2: compact variant shows only the price, even with token data", () => {
    render(<RunCostBadge variant="compact" cost={0.012} tokensIn={9000} tokensOut={119} />);
    expect(screen.getByText("$0.012")).toBeInTheDocument();
    expect(screen.queryByText(/tok/)).not.toBeInTheDocument();
  });

  it("AC-C2: full variant shows '9,119 tok · $0.0013' (in+out, en-US separators)", () => {
    render(<RunCostBadge variant="full" cost={0.0013} tokensIn={9000} tokensOut={119} />);
    expect(screen.getByText("9,119 tok · $0.0013")).toBeInTheDocument();
  });

  it("AC-C2: full variant without tokens shows only the price", () => {
    render(<RunCostBadge variant="full" cost={0.0013} tokensIn={null} tokensOut={null} />);
    expect(screen.getByText("$0.0013")).toBeInTheDocument();
    expect(screen.queryByText(/tok/)).not.toBeInTheDocument();
  });

  it("AC-C2: unknown cost renders a muted dash", () => {
    render(<RunCostBadge variant="compact" cost={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
