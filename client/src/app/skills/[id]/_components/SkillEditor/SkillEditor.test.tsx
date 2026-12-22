import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { SkillVersion } from "@devdigest/shared";
import { makeSkill, renderSkills, stubApi, writes } from "@/test/skills";
import { SkillEditor } from "./SkillEditor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SKILL = makeSkill({ version: 3 });
const version = (n: number, body: string, message: string | null = null): SkillVersion => ({
  skill_id: "s1",
  version: n,
  body,
  message,
  created_at: "2026-12-19T10:00:00.000Z",
});
const VERSIONS = [version(3, SKILL.body), version(2, "# Edge cases\nOld line", "Reworded"), version(1, "# Edge cases")];

function setup(tab: string) {
  const calls = stubApi(({ method, path }) => {
    if (path.endsWith("/agents")) return [{ id: "a1", name: "Security Reviewer" }];
    if (method === "GET") return VERSIONS;
    return { ...SKILL, version: 4 };
  });
  const ui = (next: string) => <SkillEditor skill={SKILL} tab={next} onTab={vi.fn()} />;
  const { rerender } = renderSkills(ui(tab));
  return { calls, show: (next: string) => rerender(ui(next)) };
}
const body = () => screen.getByLabelText("Skill body");
const save = () => screen.getByRole("button", { name: "Save skill" });

describe("SkillEditor", () => {
  it("AC-S4: shows the header and the tabs; an unknown tab opens Config", () => {
    setup("evals");
    expect(screen.getByRole("heading", { name: "edge-cases" })).toBeInTheDocument();
    expect(screen.getByText("v3")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.queryByText("Evals")).not.toBeInTheDocument();
  });

  it("AC-S5: requires name and body, warns about the agents, and Cancel restores the values", async () => {
    setup("config");
    expect(screen.getByText(/Write it as a directive/)).toBeInTheDocument();
    expect(await screen.findByText("Saving affects 1 agent.")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " " } });
    expect(save()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Name")).toHaveValue("edge-cases");
  });

  it("AC-S6: numbers the lines, counts tokens and marks an unsaved body", () => {
    setup("config");
    expect(screen.getAllByTestId("line-number").map((n) => n.textContent)).toEqual(["1", "2"]);
    expect(screen.getByText("~6 tokens")).toBeInTheDocument();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    fireEvent.change(body(), { target: { value: "new" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    fireEvent.change(body(), { target: { value: SKILL.body } });
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
  });

  it("AC-S7: asks what changed only for the body and sends only the changed fields", async () => {
    const { calls } = setup("config");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "renamed" } });
    expect(screen.queryByLabelText("What changed?")).not.toBeInTheDocument();
    fireEvent.change(body(), { target: { value: "new" } });
    fireEvent.change(screen.getByLabelText("What changed?"), { target: { value: "Shorter" } });
    fireEvent.click(save());
    expect(await screen.findByText("Skill saved (v4)")).toBeInTheDocument();
    expect(writes(calls)).toEqual([
      { method: "PUT", path: "/skills/s1", body: { name: "renamed", body: "new", message: "Shorter" } },
    ]);
  });

  it("AC-S8/AC-S9: Preview shows the unsaved body, and the draft survives a tab switch", () => {
    const { show } = setup("config");
    fireEvent.change(body(), { target: { value: "## Draft heading" } });
    show("preview");
    expect(screen.getByRole("heading", { name: "Draft heading" })).toBeInTheDocument();
    show("config");
    expect(body()).toHaveValue("## Draft heading");
  });

  it("AC-S10: Stats lists the agents with a link to their Skills tab and no other metrics", async () => {
    setup("stats");
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(link).toHaveAttribute("href", "/agents/a1?tab=skills");
    expect(screen.queryByText(/accept/i)).not.toBeInTheDocument();
  });

  it("AC-S11: Versions shows captions, a diff with the current version, and restores after a confirmation", async () => {
    const { calls } = setup("versions");
    const [current, second, first] = await screen.findAllByTestId("skill-version");
    expect(within(current!).getByText("+1 −1 lines")).toBeInTheDocument();
    expect(within(current!).getByText("Current")).toBeInTheDocument();
    expect(within(current!).queryByRole("button")).not.toBeInTheDocument();
    expect(within(second!).getByText("Reworded")).toBeInTheDocument();
    expect(within(first!).getByText("Initial version")).toBeInTheDocument();

    fireEvent.click(within(second!).getByRole("button", { name: "Diff" }));
    expect(within(second!).getByText("- Old line")).toBeInTheDocument();
    expect(within(second!).getByText("+ Check null.")).toBeInTheDocument();

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const restore = within(second!).getByRole("button", { name: "Restore" });
    fireEvent.click(restore);
    expect(writes(calls)).toEqual([]);
    confirm.mockReturnValue(true);
    fireEvent.click(restore);
    await waitFor(() => expect(writes(calls)).toMatchObject([{ method: "POST", path: "/skills/s1/versions/2/restore" }]));
  });
});
