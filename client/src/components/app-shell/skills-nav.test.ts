import { describe, it, expect } from "vitest";
import { NAV, SHORTCUTS } from "@devdigest/ui";
import { activeKeyFor } from "./helpers";

describe("navigation", () => {
  it("AC-S20: SKILLS LAB has Skills and Agents, and g s opens Skills", () => {
    const lab = NAV.find((group) => group.section === "SKILLS LAB")!;
    expect(lab.items.map((item) => item.key)).toEqual(["skills", "agents"]);
    expect(lab.items[0]).toMatchObject({ href: "/skills", gKey: "s" });
    expect(SHORTCUTS.map((shortcut) => shortcut.keys)).toContain("g s");
    expect(activeKeyFor("/skills/1")).toBe("skills");
  });
});
