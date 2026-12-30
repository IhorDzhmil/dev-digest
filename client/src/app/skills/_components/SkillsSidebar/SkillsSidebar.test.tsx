import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { makeSkill, renderSkills, stubApi, writes } from "@/test/skills";
import { SkillsSidebar } from "./SkillsSidebar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SKILLS = [
  makeSkill({ agent_count: 2, version: 3 }),
  makeSkill({ id: "s2", name: "flaky-tests", description: "Random order", source: "imported_file", enabled: false }),
];

function setup(answer: Parameters<typeof stubApi>[0] = () => SKILLS) {
  const calls = stubApi(answer);
  const onOpen = vi.fn();
  const onActiveDeleted = vi.fn();
  renderSkills(<SkillsSidebar activeId="s1" onOpen={onOpen} onActiveDeleted={onActiveDeleted} />);
  return { calls, onOpen, onActiveDeleted };
}
const card = async (name: string) =>
  (await screen.findByText(name)).closest<HTMLElement>('[data-testid="skill-card"]')!;

describe("SkillsSidebar", () => {
  it("AC-S1/AC-S2: shows the cards, and a click opens the skill", async () => {
    const { onOpen } = setup();
    const first = await card("edge-cases");
    for (const text of ["Check boundaries", "custom", "Manual • v3", "2 agents"]) {
      expect(within(first).getByText(text)).toBeInTheDocument();
    }
    fireEvent.click(first);
    expect(onOpen).toHaveBeenCalledWith("s1");
  });

  it("AC-S1: shows the empty and the error state", async () => {
    setup(() => []);
    expect(await screen.findByText("No skills yet")).toBeInTheDocument();
    cleanup();
    setup(() => new Response("{}", { status: 500 }));
    expect(await screen.findByText("Could not load skills.")).toBeInTheDocument();
  });

  it("AC-S2: searches in the name and the description", async () => {
    setup();
    await card("edge-cases");
    fireEvent.change(screen.getByLabelText("Search skills…"), { target: { value: " RANDOM " } });
    expect(screen.queryByText("edge-cases")).not.toBeInTheDocument();
    expect(screen.getByText("flaky-tests")).toBeInTheDocument();
  });

  it("AC-S2/AC-S13: the toggle saves and does not open; only the unvetted skill is marked", async () => {
    const { calls, onOpen } = setup();
    const imported = await card("flaky-tests");
    expect(within(imported).getByText("needs vetting")).toBeInTheDocument();
    expect(screen.getAllByText("needs vetting")).toHaveLength(1);
    fireEvent.click(within(imported).getByRole("switch"));
    await waitFor(() => expect(writes(calls)).toEqual([{ method: "PUT", path: "/skills/s2", body: { enabled: true } }]));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("AC-S14: delete names the affected agents and leaves the open skill", async () => {
    const { calls, onOpen, onActiveDeleted } = setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const remove = within(await card("edge-cases")).getByRole("button", { name: "Delete skill" });
    fireEvent.click(remove);
    expect(confirm.mock.calls[0]![0]).toContain("2 agents will lose it.");
    expect(writes(calls)).toEqual([]);

    confirm.mockReturnValue(true);
    fireEvent.click(remove);
    await waitFor(() => expect(onActiveDeleted).toHaveBeenCalled());
    expect(writes(calls)).toMatchObject([{ method: "DELETE", path: "/skills/s1" }]);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("AC-S3: creates a skill from the menu and opens it", async () => {
    const { calls, onOpen } = setup(({ method }) => (method === "POST" ? makeSkill({ id: "new" }) : SKILLS));
    await card("edge-cases");
    fireEvent.click(screen.getByRole("button", { name: "Add Skill" }));
    expect(screen.getByText("Import from file")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Create"));
    const submit = screen.getByRole("button", { name: "Create skill" });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "n" } });
    fireEvent.change(screen.getByLabelText("Skill body"), { target: { value: "b" } });
    fireEvent.click(submit);
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith("new"));
    expect(writes(calls)[0]!.body).toEqual({ name: "n", description: "", type: "custom", body: "b", source: "manual" });
  });
});
