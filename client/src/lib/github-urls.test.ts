import { describe, it, expect } from "vitest";
import { githubBlobUrl, githubPrUrl } from "./github-urls";

describe("github urls", () => {
  it("links to a pull request", () => {
    expect(githubPrUrl("acme/api", 7)).toBe("https://github.com/acme/api/pull/7");
  });

  it("links to a file, encoding the path but not its slashes", () => {
    const file = "app/[id]/my file.ts";
    const base = "https://github.com/acme/api/blob/abc/app/%5Bid%5D/my%20file.ts";
    expect(githubBlobUrl("acme/api", "abc", file)).toBe(base);
    expect(githubBlobUrl("acme/api", "abc", file, 3, 3)).toBe(`${base}#L3`);
    expect(githubBlobUrl("acme/api", "abc", file, 3, 8)).toBe(`${base}#L3-L8`);
  });
});
