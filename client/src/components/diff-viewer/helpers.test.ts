import { describe, it, expect } from "vitest";
import { commentTargetFor } from "./comments";
import { parsePatch } from "./helpers";

describe("parsePatch", () => {
  it("numbers added, removed and context lines from each hunk header", () => {
    const lines = parsePatch("@@ -1,2 +1,2 @@\n same\n-old\n+new\n@@ -10 +20 @@ fn()\n later");
    expect(lines).toEqual([
      { kind: "hunk", text: "@@ -1,2 +1,2 @@" },
      { kind: "ctx", text: "same", oldNo: 1, newNo: 1 },
      { kind: "del", text: "old", oldNo: 2 },
      { kind: "add", text: "new", newNo: 2 },
      { kind: "hunk", text: "@@ -10 +20 @@ fn()" },
      { kind: "ctx", text: "later", oldNo: 10, newNo: 20 },
    ]);
    expect(parsePatch(null)).toEqual([]);
  });

  it("does not count the no-newline marker as a line", () => {
    const lines = parsePatch(
      [
        "@@ -1,2 +1,2 @@",
        " ctx",
        "-old",
        "\\ No newline at end of file",
        "+new",
        "\\ No newline at end of file",
      ].join("\n"),
    );

    const added = lines.find((l) => l.kind === "add")!;
    expect(commentTargetFor(added)).toEqual({ line: 2, side: "RIGHT" });

    // The marker stays visible, but it has no number and cannot be commented on.
    const marker = lines.at(-1)!;
    expect(marker.text).toBe("\\ No newline at end of file");
    expect(marker.oldNo).toBeUndefined();
    expect(marker.newNo).toBeUndefined();
    expect(commentTargetFor(marker)).toBeNull();
  });
});
