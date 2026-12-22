import { describe, it, expect } from "vitest";
import { needsVetting } from "./helpers";

describe("needsVetting", () => {
  it("AC-S13: only for an imported skill that was never enabled", () => {
    expect(needsVetting({ source: "imported_file", vetted_at: null })).toBe(true);
    expect(needsVetting({ source: "imported_file", vetted_at: "2026-12-19T00:00:00Z" })).toBe(false);
    expect(needsVetting({ source: "manual", vetted_at: null })).toBe(false);
  });
});
