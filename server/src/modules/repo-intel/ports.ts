import type { GitClient } from '@devdigest/shared';
import type { FileRankRow, IndexState, IndexStatus } from './types.js';

// ---- Data -------------------------------------------------------------------

/** Row shape the indexer pipeline buffers up before persistence. */
export interface IndexerSymbolRow {
  repoId: string;
  path: string;
  name: string;
  kind: string;
  line: number;
  endLine: number | null;
  exported: boolean;
  signature: string | null;
  contentHash: string;
}

export interface IndexerReferenceRow {
  repoId: string;
  fromPath: string;
  toSymbol: string;
  line: number;
  contentHash: string;
}

/** Bundle of values the pipeline persists into `repo_index_state`. */
export interface IndexStateUpsert {
  repoId: string;
  lastIndexedSha: string;
  indexerVersion: number;
  status: IndexStatus;
  filesIndexed: number;
  filesSkipped: number;
  stats: Record<string, unknown>;
}

/** Minimal repo shape the facade needs to call CodeIndex on a clone. */
export interface RepoBasics {
  id: string;
  owner: string;
  name: string;
  defaultBranch: string;
  clonePath: string | null;
}

/** Cached row from the `symbols` table. */
export interface CachedSymbolRow {
  path: string;
  name: string;
  kind: string;
  line: number | null;
}

/** Cached row from the `references` table. */
export interface CachedReferenceRow {
  fromPath: string;
  toSymbol: string;
  line: number;
}

/** Import-graph edge (importer → imported), repo-relative paths. */
export interface IndexerEdgeRow {
  fromFile: string;
  toFile: string;
}

/** One `file_rank` row the rank step buffers before persistence. */
export interface IndexerFileRankRow {
  filePath: string;
  pagerank: number;
  hotness: number;
  rank: number;
  percentile: number;
}

/** Precomputed per-file facts (endpoints/crons) the indexer writes for blast. */
export interface IndexerFileFactsRow {
  filePath: string;
  endpoints: string[];
  crons: string[];
}

/** Import graph and the file rank computed from it. */
export interface IndexerGraph {
  edges: IndexerEdgeRow[];
  ranks: IndexerFileRankRow[];
}

/** Everything a full index replaces. `graph: null` keeps the previous graph, rank and facts. */
export interface FullIndexWrite {
  symbols: IndexerSymbolRow[];
  references: IndexerReferenceRow[];
  graph: (IndexerGraph & { facts: IndexerFileFactsRow[] }) | null;
}

/** Rows of the changed files. `graph: null` keeps the previous graph and rank. */
export interface IndexPatch {
  files: string[];
  symbols: IndexerSymbolRow[];
  references: IndexerReferenceRow[];
  facts: IndexerFileFactsRow[];
  graph: IndexerGraph | null;
}

/** Candidate row for the repo-map renderer (symbols × file_rank). */
export interface RepoMapCandidateRow {
  path: string;
  name: string;
  exported: boolean;
  signature: string | null;
  rank: number;
}

/** Full symbol row (with the T2 columns) — for getSymbolsInFiles + blast. */
export interface FullSymbolRow {
  path: string;
  name: string;
  kind: string;
  line: number | null;
  endLine: number | null;
  exported: boolean;
  signature: string | null;
}

/** A resolved cross-file caller (reference whose decl_file is a changed file). */
export interface ResolvedCallerRow {
  fromPath: string;
  toSymbol: string;
  line: number;
  rank: number;
}

// ---- Ports ------------------------------------------------------------------

export interface RepoIntelRepository {
  getRepoBasics(repoId: string): Promise<RepoBasics | null>;

  /** `null` when there is no state row or it cannot be read; never throws. */
  tryGetIndexState(repoId: string): Promise<IndexState | null>;
  upsertIndexState(state: IndexStateUpsert): Promise<void>;
  /** Bump `updated_at` only. */
  touchIndexState(repoId: string): Promise<void>;
  /** Remember a new commit that changed no indexed file. */
  advanceSha(repoId: string, sha: string): Promise<void>;

  /** Replace the whole index of a repo, all or nothing. */
  replaceIndex(repoId: string, index: FullIndexWrite): Promise<void>;
  /** Replace the rows of the changed files and the graph, all or nothing. */
  patchIndex(repoId: string, patch: IndexPatch): Promise<void>;

  getEdges(repoId: string): Promise<IndexerEdgeRow[]>;
  getFileRankFor(repoId: string, paths: string[]): Promise<FileRankRow[]>;
  /** Highest rank first. */
  getRankedPaths(repoId: string, limit: number): Promise<{ path: string; rank: number }[]>;
  getSymbolRows(repoId: string, paths: string[]): Promise<FullSymbolRow[]>;
  /** References to `names` that resolved to one of `declFiles`. */
  getResolvedCallers(
    repoId: string,
    declFiles: string[],
    names: string[],
  ): Promise<ResolvedCallerRow[]>;
  getFileFacts(repoId: string, files: string[]): Promise<IndexerFileFactsRow[]>;

  /** Symbols with a signature, highest file rank first. */
  getRepoMapCandidates(repoId: string): Promise<RepoMapCandidateRow[]>;
  getRepoMapCache(
    repoId: string,
    commitSha: string,
    tokenBudget: number,
  ): Promise<{ mapText: string; tokenCount: number } | null>;
  putRepoMapCache(
    repoId: string,
    commitSha: string,
    tokenBudget: number,
    mapText: string,
    tokenCount: number,
  ): Promise<void>;
  deleteRepoMapCache(repoId: string): Promise<void>;
}

export interface ParsedSymbol {
  name: string;
  kind: string;
  line: number;
  endLine: number;
  exported: boolean;
  signature: string | null;
}

/** Syntax-level facts about one source file. Paths only select the language. */
export interface CodeParser {
  /** False for a language that cannot be parsed; the parse methods return [] for it. */
  supports(file: string): boolean;
  parseSymbols(file: string, source: string): ParsedSymbol[];
  parseReferences(file: string, source: string): { toSymbol: string; line: number }[];
  parseImports(file: string, source: string): { name: string }[];
  /** Bare calls, `new` expressions and JSX tags. */
  parseInvocationHeads(file: string, source: string): { name: string; line: number }[];
  extractEndpoints(source: string): string[];
  extractCrons(source: string): string[];
}

export interface DepGraph {
  /** Local imports among `files` (repo-relative) under `root`: `from` imports `to`. */
  buildEdges(root: string, files: string[]): Promise<{ from: string; to: string }[]>;
}

export interface Tokenizer {
  count(text: string): number;
}

/** What the indexing pipelines need. */
export interface IndexerDeps {
  repository: RepoIntelRepository;
  git: Pick<GitClient, 'currentHead' | 'diffNameOnly'>;
  parser: CodeParser;
  depgraph: DepGraph;
  tokenizer: Tokenizer;
}
