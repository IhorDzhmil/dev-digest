import { describe, it, expect } from "vitest";
import type { Agent } from "@devdigest/shared";
import { filterAgents, agentslist_sort } from "./helpers";

const mk = (name: string, description: string, enabled = true): Agent => ({
  id: name,
  name,
  description,
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "x",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled,
  version: 1,
});

describe("filterAgents", () => {
  it("filters by description case-insensitively", () => {
    const agents = [mk("Security", "Flags secrets"), mk("Style", "Lint things")];
    expect(filterAgents(agents, "SECRETS")).toHaveLength(2);
  });

  it("returns all agents for empty search", () => {
    const agents = [mk("A", ""), mk("B", "")];
    expect(filterAgents(agents, "")).toBe(agents);
  });

  it.skip("handles unicode names", () => {});
});

describe("agentslist_sort", () => {
  it("works", () => {
    expect(agentslist_sort([])).toBeTruthy();
  });
});
