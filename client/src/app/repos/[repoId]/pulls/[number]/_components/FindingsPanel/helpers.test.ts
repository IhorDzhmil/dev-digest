import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import { countBySeverity, visibleFindings } from "./helpers";

function f(id: string, severity: FindingRecord["severity"], confidence = 0.9): FindingRecord {
  return {
    id,
    severity,
    category: "bug",
    title: id,
    file: "a.ts",
    start_line: 1,
    end_line: 1,
    rationale: "r",
    suggestion: null,
    confidence,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
  } as FindingRecord;
}

describe("countBySeverity", () => {
  it("AC-S1 returns all three keys with zeros for an empty list", () => {
    expect(countBySeverity([])).toEqual({ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 });
  });

  it("AC-S1 counts findings of each level", () => {
    const list = [f("a", "CRITICAL"), f("b", "WARNING"), f("c", "WARNING"), f("d", "SUGGESTION"), f("e", "CRITICAL"), f("g", "WARNING")];
    expect(countBySeverity(list)).toEqual({ CRITICAL: 2, WARNING: 3, SUGGESTION: 1 });
  });

  it("AC-S1 keeps zeros for absent levels", () => {
    expect(countBySeverity([f("a", "SUGGESTION")])).toEqual({ CRITICAL: 0, WARNING: 0, SUGGESTION: 1 });
  });
});

describe("visibleFindings with severity", () => {
  const list = [f("s1", "SUGGESTION"), f("w1", "WARNING", 0.3), f("w2", "WARNING"), f("c1", "CRITICAL")];

  it("AC-S3 keeps only the exact level", () => {
    expect(visibleFindings(list, false, "WARNING").map((x) => x.id).sort()).toEqual(["w1", "w2"]);
  });

  it("AC-S3 null / undefined severity returns all, sorted by severity", () => {
    expect(visibleFindings(list, false, null).map((x) => x.id)).toEqual(["c1", "w1", "w2", "s1"]);
    expect(visibleFindings(list, false).map((x) => x.id)).toEqual(["c1", "w1", "w2", "s1"]);
  });

  it("AC-S10 combines hide-low and severity", () => {
    expect(visibleFindings(list, true, "WARNING").map((x) => x.id)).toEqual(["w2"]);
    expect(visibleFindings([f("w1", "WARNING", 0.3)], true, "WARNING")).toEqual([]);
  });
});
