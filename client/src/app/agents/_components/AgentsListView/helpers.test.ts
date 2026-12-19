import { describe, it, expect } from "vitest";
import type { Agent } from "@devdigest/shared";
import { filterAgents } from "./helpers";

const AGENTS = [
  { id: "1", name: "Security", description: "Finds secrets" },
  { id: "2", name: "Perf", description: "Finds slow queries" },
] as Agent[];
const ids = (search: string) => filterAgents(AGENTS, search).map((a) => a.id);

describe("filterAgents", () => {
  it("searches name and description, ignoring case and outer spaces", () => {
    expect(ids("")).toEqual(["1", "2"]);
    expect(ids(" SECUR ")).toEqual(["1"]);
    expect(ids("slow")).toEqual(["2"]);
    expect(ids("nothing")).toEqual([]);
  });
});
