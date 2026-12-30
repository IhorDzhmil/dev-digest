import { describe, it, expect } from "vitest";
import { NAV, SHORTCUTS } from "@devdigest/ui";
import { activeKeyFor } from "./helpers";

describe("navigation", () => {
  it("AC-S20: SKILLS LAB has Skills and Agents, and g s opens Skills", () => {
    const lab = NAV.find((group) => group.section === "SKILLS LAB")!;
    expect(lab.items.map((item) => item.key).slice(0, 2)).toEqual(["skills", "agents"]);
    expect(lab.items[0]).toMatchObject({ href: "/skills", gKey: "s" });
    expect(SHORTCUTS.map((shortcut) => shortcut.keys)).toContain("g s");
    expect(activeKeyFor("/skills/1")).toBe("skills");
  });

  it("AC-C15: SKILLS LAB has Conventions, and it is active on the Conventions page", () => {
    const lab = NAV.find((group) => group.section === "SKILLS LAB")!;
    const item = lab.items.find((entry) => entry.key === "conventions");
    expect(item).toMatchObject({ label: "Conventions", href: "/repos/:repoId/conventions" });
    expect(item!.icon).toBeTruthy();
    expect(activeKeyFor("/repos/r1/conventions")).toBe("conventions");
  });
});
