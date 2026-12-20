import { describe, it, expect } from "vitest";
import { countChanges, diffLines } from "./helpers";

const show = (before: string, after: string) =>
  diffLines(before, after).map((line) => ({ same: " ", added: "+", removed: "-" })[line.kind] + line.text);

describe("diffLines", () => {
  it("AC-S11: finds added, removed and unchanged lines", () => {
    expect(show("a\nb\nc\nd", "a\nc\nx\nd")).toEqual([" a", "-b", " c", "+x", " d"]);
    expect(show("a", "a")).toEqual([" a"]);
    expect(show("a\na", "a")).toEqual([" a", "-a"]);
  });

  it("AC-S11: stays correct for texts that are too large to compare line by line", () => {
    const make = (prefix: string) => Array.from({ length: 3000 }, (_, i) => `${prefix}${i}`).join("\n");
    expect(countChanges(diffLines(make("a"), make("b")))).toEqual({ added: 3000, removed: 3000 });
  });
});
