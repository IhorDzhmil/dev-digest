import { describe, it, expect } from "vitest";
import { commentTargetFor } from "./comments";
import { parsePatch } from "./helpers";

describe("parsePatch", () => {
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
