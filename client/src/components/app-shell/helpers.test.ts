import { describe, it, expect } from "vitest";
import type { Repo } from "@/lib/types";
import { activeKeyFor, isTextInput, toShellRepo } from "./helpers";

describe("app shell helpers", () => {
  it.each([
    ["/repos/r1/pulls/7", "pulls"],
    ["/agents/a1", "agents"],
    ["/settings/api-keys", "settings"],
    ["/", ""],
  ])("highlights the section of %s", (path, key) => {
    expect(activeKeyFor(path)).toBe(key);
  });

  it("recognises text fields, so shortcuts do not fire while typing", () => {
    expect(isTextInput(document.createElement("input"))).toBe(true);
    expect(isTextInput(document.createElement("textarea"))).toBe(true);
    // jsdom has no isContentEditable, so this is undefined here and false in a browser.
    expect(isTextInput(document.createElement("button"))).toBeFalsy();
    expect(isTextInput(null)).toBe(false);
  });

  it("labels a repo as synced only after it was polled", () => {
    const repo = { id: "r1", full_name: "acme/api", default_branch: "main", last_polled_at: null } as Repo;
    expect(toShellRepo(repo).syncedLabel).toBe("not synced");
    expect(toShellRepo({ ...repo, last_polled_at: "2026-01-01T00:00:00Z" }).syncedLabel).toBe("synced");
  });
});
