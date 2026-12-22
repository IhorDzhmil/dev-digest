import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { makeCandidate, makeRepo, renderConventions } from "@/test/conventions";
import { ConventionCard } from "./ConventionCard";

afterEach(cleanup);

const renderCard = (patch = {}, handlers = {}) => {
  const props = { onToggleAccepted: vi.fn(), onReject: vi.fn(), ...handlers };
  renderConventions(<ConventionCard candidate={makeCandidate(patch)} repo={makeRepo()} {...props} />);
  return props;
};

describe("ConventionCard", () => {
  it("AC-C5: shows the rule, category, evidence, snippet and confidence", () => {
    renderCard();
    expect(screen.getByText("Throw NotFoundError when a record is missing")).toBeInTheDocument();
    expect(screen.getByText("errors")).toBeInTheDocument();
    expect(screen.getByText('if (!user) throw new NotFoundError("User not found");')).toBeInTheDocument();
    expect(screen.getByText("92% confidence")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "src/users.ts:3-5" });
    expect(link).toHaveAttribute("href", "https://github.com/acme/api/blob/abc123/src/users.ts#L3-L5");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("AC-C2: Accept marks the card; pressed again it clears the mark", () => {
    const off = renderCard();
    const card = screen.getByRole("article");
    expect(screen.queryByText("Accepted")).not.toBeInTheDocument();
    expect(card.style.borderColor).not.toBe("var(--ok)");
    const accept = screen.getByRole("button", { name: "Accept" });
    expect(accept).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(accept);
    expect(off.onToggleAccepted).toHaveBeenCalledWith(true);
    cleanup();

    const on = renderCard({ accepted: true });
    expect(screen.getByText("Accepted")).toBeInTheDocument();
    expect(screen.getByRole("article").style.borderColor).toBe("var(--ok)");
    const pressed = screen.getByRole("button", { name: "Accept" });
    expect(pressed).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pressed);
    expect(on.onToggleAccepted).toHaveBeenCalledWith(false);
  });

  it("AC-C2: Reject asks for no confirmation", () => {
    const confirm = vi.spyOn(window, "confirm");
    const props = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(props.onReject).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("AC-C1: disabled cards ignore Accept and Reject", () => {
    renderConventions(
      <ConventionCard candidate={makeCandidate()} repo={makeRepo()} onToggleAccepted={vi.fn()} onReject={vi.fn()} disabled />,
    );
    expect(screen.getByRole("button", { name: "Accept" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeDisabled();
  });
});
