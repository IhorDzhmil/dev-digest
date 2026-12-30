import { describe, it, expect } from "vitest";
import type { PrCommit, RunSummary } from "@devdigest/shared";
import { buildTimeline, outcomeOf } from "./helpers";

const run = (o: Partial<RunSummary>) => ({ run_id: "r", status: "done", ...o }) as RunSummary;
const commit = (sha: string, committed_at: string | null) => ({ sha, committed_at }) as PrCommit;

describe("outcomeOf", () => {
  it.each([
    [{ status: "running" }, "running"],
    [{ status: "failed", blockers: 2 }, "error"],
    [{ status: "cancelled" }, "cancelled"],
    [{ blockers: 1, findings_count: 3 }, "rejected"],
    [{ blockers: 0, findings_count: 3 }, "reviewed"],
    [{ blockers: null, findings_count: null }, "approved"],
  ] as [Partial<RunSummary>, string][])("%o is %s", (o, key) => {
    expect(outcomeOf(run(o)).key).toBe(key);
  });
});

describe("buildTimeline", () => {
  it("mixes runs and commits newest first, with undated entries last", () => {
    const items = buildTimeline(
      [run({ run_id: "r1", ran_at: "2026-01-02T00:00:00Z" })],
      [commit("undated", null), commit("old", "2026-01-01T00:00:00Z"), commit("new", "2026-01-03T00:00:00Z")],
    );
    expect(items.map((i) => (i.kind === "run" ? i.run.run_id : i.commit.sha))).toEqual(["new", "r1", "old", "undated"]);
  });
});
