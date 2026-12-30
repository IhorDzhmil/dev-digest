import type { ConventionCandidate, Skill } from '@devdigest/shared';

/** A repo of the workspace, as far as conventions need it. */
export interface ConventionRepo {
  id: string;
  fullName: string;
  clonePath: string | null;
}

/** A checked candidate, ready to store. The server sets `commit_sha`. */
export interface NewConvention {
  rule: string;
  category: string | null;
  evidencePath: string;
  evidenceSnippet: string;
  evidenceStartLine: number;
  evidenceEndLine: number;
  confidence: number;
  commitSha: string | null;
}

/** The skill row written together with the used candidates' deletion. */
export interface NewConventionSkill {
  name: string;
  description: string;
  body: string;
  evidenceFiles: string[];
}

/** Owns `conventions`, and reads and writes `skills` / `skill_versions` for the skill it creates. */
export interface ConventionsRepository {
  findRepo(workspaceId: string, repoId: string): Promise<ConventionRepo | undefined>;
  /** All candidates of the repo, by confidence desc, then created_at. */
  list(workspaceId: string, repoId: string): Promise<ConventionCandidate[]>;
  /** Candidates with these ids in this repo; ids that do not match are simply absent. */
  listByIds(workspaceId: string, repoId: string, ids: string[]): Promise<ConventionCandidate[]>;
  /** Undefined when no candidate has this id in the workspace. */
  setAccepted(workspaceId: string, id: string, accepted: boolean): Promise<ConventionCandidate | undefined>;
  /** False when no candidate has this id in the workspace. */
  delete(workspaceId: string, id: string): Promise<boolean>;
  /**
   * One transaction: add `rows` as non-accepted candidates. Existing candidates stay; a row whose
   * rule (normalised) already exists in the repo is skipped. Returns how many rows were added.
   */
  addCandidates(workspaceId: string, repoId: string, rows: NewConvention[]): Promise<number>;
  /**
   * One transaction: insert the skill (type convention, source extracted, enabled, version 1)
   * and delete the candidates `conventionIds`. Undefined, with nothing written, when some id
   * is no longer an accepted candidate of this repo.
   */
  createSkillAndConsume(
    workspaceId: string,
    repoId: string,
    skill: NewConventionSkill,
    conventionIds: string[],
  ): Promise<Skill | undefined>;
  /** Bodies of the workspace's `type=convention` skills, for the known rules. */
  listConventionSkillBodies(workspaceId: string): Promise<string[]>;
}

/** Repo-intel reads the scan needs. The repo-intel facade satisfies this structurally. */
export interface ConventionIntel {
  getConventionSamples(repoId: string, n: number): Promise<string[]>;
  getIndexState(repoId: string): Promise<{ lastIndexedSha: string }>;
}

/** Reads of a clone on disk. Every file read goes through `readContainedFile`. */
export interface CheckoutFiles {
  /** Names of the entries in the clone root; [] when the directory cannot be read. */
  listRoot(cloneRoot: string): Promise<string[]>;
  /** File text, or null when the file cannot be read safely. */
  read(cloneRoot: string, rel: string): Promise<string | null>;
}

/** The request logger (pino-compatible: `(obj, msg)`). Scans log their progress through it. */
export interface ScanLog {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}
