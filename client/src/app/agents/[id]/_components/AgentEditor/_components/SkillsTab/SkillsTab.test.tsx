import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { makeSkill, renderSkills, stubApi, writes } from "@/test/skills";
import { SkillsTab } from "./SkillsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SKILLS = ["alpha", "beta", "gamma"].map((name) => makeSkill({ id: name, name, enabled: name !== "beta" }));

/** A small server: keeps the links, so a refetch returns what was saved. */
function setup({ failSaves = false, gate }: { failSaves?: boolean; gate?: Promise<void> } = {}) {
  let ids = ["gamma", "alpha"];
  const calls = stubApi(async ({ method, path, body }) => {
    if (path === "/skills") return SKILLS;
    if (method === "POST") {
      await gate;
      if (failSaves) return new Response("{}", { status: 500 });
      ids = (body as { skill_ids: string[] }).skill_ids;
    }
    return ids.map((skill_id, order) => ({ agent_id: "ag", skill_id, order }));
  });
  renderSkills(<SkillsTab agentId="ag" />);
  return calls;
}
const rows = () => screen.getAllByTestId("agent-skill");
const order = () => rows().map((row) => ["alpha", "beta", "gamma"].find((name) => within(row).queryByText(name)));
const checkbox = (row: HTMLElement) => within(row).getByRole("checkbox");
const handle = (name: string) => screen.getByRole("button", { name: `Reorder ${name}` });
const saved = (calls: ReturnType<typeof setup>) =>
  writes(calls).map((call) => (call.body as { skill_ids: string[] }).skill_ids);

describe("SkillsTab", () => {
  it("AC-S15/AC-S18: lists linked skills first and marks a globally disabled one", async () => {
    const calls = setup();
    await screen.findByText("2 of 3 enabled");
    expect(order()).toEqual(["gamma", "alpha", "beta"]);
    const beta = rows()[2]!;
    expect(within(beta).getByText("disabled")).toBeInTheDocument();
    expect(checkbox(beta)).toHaveAttribute("aria-checked", "false");

    fireEvent.click(checkbox(beta));
    expect(await screen.findByText("3 of 3 enabled")).toBeInTheDocument();
    await waitFor(() => expect(saved(calls)).toEqual([["gamma", "alpha", "beta"]]));
  });

  it("AC-S15: unlinks a skill", async () => {
    const calls = setup();
    await screen.findByText("2 of 3 enabled");
    fireEvent.click(checkbox(rows()[0]!));
    await waitFor(() => expect(saved(calls)).toEqual([["alpha"]]));
  });

  it("AC-S16: reorders with the keyboard and by dragging", async () => {
    const calls = setup();
    await screen.findByText("2 of 3 enabled");
    handle("alpha").focus();
    fireEvent.keyDown(handle("alpha"), { key: "ArrowUp" });
    await waitFor(() => expect(order()).toEqual(["alpha", "gamma", "beta"]));
    expect(handle("alpha")).toHaveFocus();

    fireEvent.dragStart(rows()[0]!);
    fireEvent.dragOver(rows()[1]!);
    fireEvent.drop(rows()[1]!);
    await waitFor(() => expect(saved(calls)).toEqual([["alpha", "gamma"], ["gamma", "alpha"]]));
  });

  it("AC-S16: reordering is off for unlinked skills and while a filter is active", async () => {
    setup();
    await screen.findByText("2 of 3 enabled");
    expect(handle("beta")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Filter skills…"), { target: { value: "ALP" } });
    expect(order()).toEqual(["alpha"]);
    expect(handle("alpha")).toBeDisabled();
  });

  it("AC-S17: quick changes are sent one after another", async () => {
    let open = () => {};
    const calls = setup({ gate: new Promise<void>((resolve) => (open = resolve)) });
    await screen.findByText("2 of 3 enabled");
    fireEvent.click(checkbox(rows()[2]!));
    await screen.findByText("3 of 3 enabled");
    fireEvent.click(checkbox(rows()[0]!));
    await screen.findByText("2 of 3 enabled");
    expect(saved(calls)).toEqual([["gamma", "alpha", "beta"]]);
    open();
    await waitFor(() => expect(saved(calls)).toEqual([["gamma", "alpha", "beta"], ["alpha", "beta"]]));
    await waitFor(() => expect(order()).toEqual(["alpha", "beta", "gamma"]));
  });

  it("AC-S17: a failed save brings back the server state", async () => {
    let open = () => {};
    setup({ failSaves: true, gate: new Promise<void>((resolve) => (open = resolve)) });
    await screen.findByText("2 of 3 enabled");
    fireEvent.click(checkbox(rows()[2]!));
    await screen.findByText("3 of 3 enabled");
    open();
    expect(await screen.findByText("2 of 3 enabled")).toBeInTheDocument();
  });
});
