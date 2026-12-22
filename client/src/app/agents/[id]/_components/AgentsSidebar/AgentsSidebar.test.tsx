import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { AgentListItem } from "@devdigest/shared";
import { renderSkills } from "@/test/skills";
import { AgentsSidebar } from "./AgentsSidebar";

afterEach(cleanup);

describe("AgentsSidebar", () => {
  it("AC-S19: shows the number of skills on each card", () => {
    const agent = { name: "A", description: "", model: "m", enabled: true } as AgentListItem;
    renderSkills(
      <AgentsSidebar
        agents={[{ ...agent, id: "1", skill_count: 1 }, { ...agent, id: "2", skill_count: 0 }]}
        activeId="1"
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        onCreate={vi.fn()}
      />,
    );
    expect(screen.getByText("1 skill")).toBeInTheDocument();
    expect(screen.getByText("0 skills")).toBeInTheDocument();
  });

  it("Add calls onCreate at once, without a menu", () => {
    const onCreate = vi.fn();
    renderSkills(
      <AgentsSidebar agents={[]} activeId="" onSelect={vi.fn()} onToggle={vi.fn()} onCreate={onCreate} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /add/i }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Create from scratch")).not.toBeInTheDocument();
  });
});
