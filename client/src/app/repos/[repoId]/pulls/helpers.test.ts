import { describe, it, expect } from "vitest";
import { countPulls, filterPulls } from "./helpers";
import type { PrMeta } from "./constants";

const pr = (number: number, o: Partial<PrMeta>) =>
  ({ number, title: `PR ${number}`, status: "needs_review", updated_at: null, ...o }) as PrMeta;

const PULLS = [
  pr(12, { title: "Add retries", updated_at: "2026-01-02T00:00:00Z" }),
  pr(7, { title: "Fix login", status: "reviewed", updated_at: "2026-01-03T00:00:00Z" }),
  pr(30, { title: "Old cleanup", status: "merged", updated_at: "2026-01-01T00:00:00Z" }),
];
const numbers = (o: Partial<{ status: string; query: string; sort: string }>) =>
  filterPulls(PULLS, { status: "all", query: "", sort: "newest", ...o }).map((p) => p.number);

describe("filterPulls", () => {
  it("sorts by update time without changing the input", () => {
    expect(numbers({})).toEqual([7, 12, 30]);
    expect(numbers({ sort: "oldest" })).toEqual([30, 12, 7]);
    expect(PULLS.map((p) => p.number)).toEqual([12, 7, 30]);
  });

  it("filters by status and by title or number", () => {
    expect(numbers({ status: "needs_review" })).toEqual([12]);
    expect(numbers({ query: "  LOGIN " })).toEqual([7]);
    expect(numbers({ query: "30" })).toEqual([30]);
  });
});

describe("countPulls", () => {
  it("counts merged PRs neither as open nor as needing review", () => {
    expect(countPulls(PULLS)).toEqual({ open: 2, needsReview: 1 });
  });
});
