import { describe, it, expect } from "vitest";
import { makeSkill } from "@/test/skills";
import { moveItem, splitSkills } from "./helpers";

describe("SkillsTab helpers", () => {
  it("AC-S15: puts linked skills first in their order and ignores deleted ones", () => {
    const skills = ["a", "b", "c", "d"].map((id) => makeSkill({ id }));
    const links = ["d", "gone", "b"].map((skill_id, order) => ({ agent_id: "ag", skill_id, order }));
    const { linked, others } = splitSkills(skills, links);
    expect(linked.map((skill) => skill.id)).toEqual(["d", "b"]);
    expect(others.map((skill) => skill.id)).toEqual(["a", "c"]);
  });

  it("AC-S16: moves an item and ignores targets outside the list", () => {
    const items = ["a", "b", "c"];
    expect(moveItem(items, 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(items, 2, 0)).toEqual(["c", "a", "b"]);
    for (const [from, to] of [[0, -1], [2, 3], [1, 1], [-1, 0]] as const) {
      expect(moveItem(items, from, to)).toBe(items);
    }
  });
});
