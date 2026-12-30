import { describe, it, expect } from "vitest";
import type { PrReviewComment } from "@/lib/types";
import { buildThreads, commentTargetFor, keysForLine, partitionThreads } from "./comments";

const comment = (id: number, o: Partial<PrReviewComment> = {}) =>
  ({ id, in_reply_to_id: null, line: 5, side: "RIGHT", created_at: `2026-01-0${id}T00:00:00Z`, ...o }) as PrReviewComment;

describe("buildThreads", () => {
  it("groups replies under their root, oldest first, anchored where the root is", () => {
    const threads = buildThreads([
      comment(3, { in_reply_to_id: 1, line: null }),
      comment(1),
      comment(2, { line: 9, side: "LEFT" }),
    ]);

    expect(threads.map((t) => [t.rootId, t.comments.map((c) => c.id)])).toEqual([
      [1, [1, 3]],
      [2, [2]],
    ]);
    expect(threads[0]).toMatchObject({ line: 5, side: "RIGHT", isOutdated: false });
  });
});

describe("partitionThreads", () => {
  it("keeps threads without a rendered line as outdated instead of dropping them", () => {
    const threads = buildThreads([comment(1), comment(2, { line: null }), comment(3, { line: 99 })]);
    const { matched, outdated } = partitionThreads(threads, new Set(["RIGHT:5"]));

    expect(matched.get("RIGHT:5")?.map((t) => t.rootId)).toEqual([1]);
    expect(outdated.map((t) => t.rootId)).toEqual([2, 3]);
  });
});

describe("line anchors", () => {
  it("hosts threads on both sides of a context line, but comments on the new side", () => {
    const ctx = { kind: "ctx", text: "", oldNo: 3, newNo: 4 } as const;
    expect(keysForLine(ctx)).toEqual(["RIGHT:4", "LEFT:3"]);
    expect(commentTargetFor(ctx)).toEqual({ line: 4, side: "RIGHT" });
  });

  it("uses the old side for removed lines and nothing for hunk headers", () => {
    expect(commentTargetFor({ kind: "del", text: "", oldNo: 3 })).toEqual({ line: 3, side: "LEFT" });
    expect(commentTargetFor({ kind: "hunk", text: "@@" })).toBeNull();
  });
});
