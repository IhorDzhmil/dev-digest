/* Pure rules of the conventions page: evidence links and labels, counters, window defaults. */
import type { ConventionCandidate, Repo } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";

/** Opens the evidence lines on GitHub; the indexed commit pins them, the default branch is the fallback. */
export function evidenceUrl(repo: Repo, candidate: ConventionCandidate): string {
  return githubBlobUrl(
    repo.full_name,
    candidate.commit_sha ?? repo.default_branch,
    candidate.evidence_path,
    candidate.evidence_start_line ?? undefined,
    candidate.evidence_end_line ?? undefined,
  );
}

/** `path:start-end`, the text of the evidence link. */
export function evidenceLabel(candidate: ConventionCandidate): string {
  const { evidence_path, evidence_start_line, evidence_end_line } = candidate;
  if (evidence_start_line == null) return evidence_path;
  return `${evidence_path}:${evidence_start_line}-${evidence_end_line ?? evidence_start_line}`;
}

export function countAccepted(items: ConventionCandidate[]): { accepted: number; total: number } {
  return { accepted: items.filter((c) => c.accepted).length, total: items.length };
}

/** Ids of the accepted candidates, in list order. */
export function acceptedIds(items: ConventionCandidate[]): string[] {
  return items.filter((c) => c.accepted).map((c) => c.id);
}

/** Default values of the window; the user may change them before saving. */
export function defaultSkillName(repo: Repo): string {
  return `${repo.name}-conventions`;
}

export function defaultSkillDescription(count: number, repo: Repo): string {
  return `${count} house conventions extracted from ${repo.name}`;
}
