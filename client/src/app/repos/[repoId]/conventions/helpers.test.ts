import { describe, it, expect } from "vitest";
import { makeCandidate, makeRepo } from "@/test/conventions";
import {
  acceptedIds,
  countAccepted,
  defaultSkillDescription,
  defaultSkillName,
  evidenceLabel,
  evidenceUrl,
} from "./helpers";

describe("conventions helpers", () => {
  it("AC-C5: the evidence link opens the file at the lines of the indexed commit", () => {
    expect(evidenceUrl(makeRepo(), makeCandidate())).toBe("https://github.com/acme/api/blob/abc123/src/users.ts#L3-L5");
  });

  it("AC-C5: without commit_sha the link uses the default branch", () => {
    const repo = makeRepo({ default_branch: "develop" });
    expect(evidenceUrl(repo, makeCandidate({ commit_sha: null }))).toBe(
      "https://github.com/acme/api/blob/develop/src/users.ts#L3-L5",
    );
  });

  it("AC-C5: the label is path:start-end", () => {
    expect(evidenceLabel(makeCandidate())).toBe("src/users.ts:3-5");
  });

  it("AC-C2: the counter counts accepted candidates of all of them", () => {
    const items = [makeCandidate({ id: "a", accepted: true }), makeCandidate({ id: "b" }), makeCandidate({ id: "c", accepted: true })];
    expect(countAccepted(items)).toEqual({ accepted: 2, total: 3 });
    expect(countAccepted([])).toEqual({ accepted: 0, total: 0 });
  });

  it("AC-C3: only accepted ids are sent, in list order", () => {
    const items = [makeCandidate({ id: "a", accepted: true }), makeCandidate({ id: "b" }), makeCandidate({ id: "c", accepted: true })];
    expect(acceptedIds(items)).toEqual(["a", "c"]);
  });

  it("AC-C8: default name and description come from the repo name and the count", () => {
    expect(defaultSkillName(makeRepo())).toBe("api-conventions");
    expect(defaultSkillDescription(3, makeRepo())).toBe("3 house conventions extracted from api");
  });
});
