import type {
  AuthProvider,
  SecretsProvider,
  GitHubClient,
  GitClient,
  CodeIndex,
  Embedder,
  LLMProvider,
} from '@devdigest/shared';
import type { AppConfig } from './config.js';
import type { Db } from '../db/client.js';
import { JobRunner } from './jobs.js';
import { runBus, type RunBus } from './sse.js';
import { LocalSecretsProvider } from '../adapters/secrets/local.js';
import { LocalNoAuthProvider } from '../adapters/auth/local.js';
import { OctokitGitHubClient } from '../adapters/github/octokit.js';
import { SimpleGitClient } from '../adapters/git/simple-git.js';
import { RipgrepCodeIndex } from '../adapters/codeindex/ripgrep.js';
import { extractCrons, extractEndpoints } from '../adapters/codeindex/extract.js';
import {
  langForFile,
  parseImports,
  parseInvocationHeads,
  parseReferences,
  parseSymbols,
} from '../adapters/astgrep/index.js';
import { OpenAIProvider } from '../adapters/llm/openai.js';
import { AnthropicProvider } from '../adapters/llm/anthropic.js';
import { OpenAIEmbedder } from '../adapters/embedder/openai.js';
import { OpenRouterProvider } from '@devdigest/reviewer-core';
import { estimateCost } from '../adapters/llm/pricing.js';
import { PriceBook } from './price-book.js';
import { ConfigError } from './errors.js';
import { DrizzleAgentsRepository } from '../modules/agents/repository.js';
import { AgentsService } from '../modules/agents/service.js';
import { DrizzleSkillsRepository } from '../modules/skills/repository.js';
import { DrizzleConventionsRepository } from '../modules/conventions/repository.js';
import { ConventionsService } from '../modules/conventions/service.js';
import { checkoutFiles } from '../adapters/checkout/fs.js';
import { SkillsService } from '../modules/skills/service.js';
import { ZipArchiveReader } from '../adapters/archive/zip.js';
import { DrizzleRepoRepository } from '../modules/repos/repository.js';
import { RepoService } from '../modules/repos/service.js';
import { DrizzleReviewRepository } from '../modules/reviews/repository.js';
import { ReviewService } from '../modules/reviews/service.js';
import { DrizzlePullsRepository } from '../modules/pulls/repository.js';
import { PullsService } from '../modules/pulls/service.js';
import { DrizzleSettingsRepository } from '../modules/settings/repository.js';
import { SettingsService } from '../modules/settings/service.js';
import { DrizzleWorkspaceRepository } from '../modules/workspace/repository.js';
import { WorkspaceService } from '../modules/workspace/service.js';
import type { RepoIntel } from '../modules/repo-intel/types.js';
import type { CodeParser } from '../modules/repo-intel/ports.js';
import { DrizzleRepoIntelRepository } from '../modules/repo-intel/repository.js';
import { RepoIntelService } from '../modules/repo-intel/service.js';
import { type DepGraph, DepCruiseGraph } from '../adapters/depgraph/index.js';
import { type Tokenizer, TiktokenTokenizer } from '../adapters/tokenizer/index.js';

/** In-process source parsers behind the repo-intel `CodeParser` port. */
export const codeParser: CodeParser = {
  supports: (file) => langForFile(file) !== null,
  parseSymbols,
  parseReferences,
  parseImports,
  parseInvocationHeads,
  extractEndpoints,
  extractCrons,
};

/**
 * DI container. One per app instance. Holds config, db, the JobRunner,
 * the SSE bus, and lazily-constructed adapters resolved through SecretsProvider.
 *
 * Tests construct a container with `overrides` to inject mock adapters; the
 * Services depend on these interfaces, not the concrete classes.
 */
export interface ContainerOverrides {
  secrets?: SecretsProvider;
  auth?: AuthProvider;
  github?: GitHubClient;
  git?: GitClient;
  codeIndex?: CodeIndex;
  embedder?: Embedder;
  /** Pre-built providers by id (skip key lookup). */
  llm?: Partial<Record<'openai' | 'anthropic' | 'openrouter', LLMProvider>>;
  /** repo-intel facade (T1.1+) — tests inject mock RepoIntel implementations. */
  repoIntel?: RepoIntel;
  /** repo-intel T3 adapters — only the indexer pipeline reads these. */
  depgraph?: DepGraph;
  tokenizer?: Tokenizer;
}

export class Container {
  readonly config: AppConfig;
  readonly db: Db;
  readonly secrets: SecretsProvider;
  readonly auth: AuthProvider;
  readonly jobs: JobRunner;
  readonly runBus: RunBus;

  private _git?: GitClient;
  private _github?: GitHubClient;
  private _codeIndex?: CodeIndex;
  private _embedder?: Embedder;
  private llmCache = new Map<string, LLMProvider>();

  // Shared repository: agents are managed by one module and run by another.
  private _agentsRepo?: DrizzleAgentsRepository;
  private _skillsRepo?: DrizzleSkillsRepository;
  private _depgraph?: DepGraph;
  private _tokenizer?: Tokenizer;
  private _priceBook?: PriceBook;

  // Use cases, one service per module. Routes call these.
  private _agentsService?: AgentsService;
  private _pullsService?: PullsService;
  private _repoIntelService?: RepoIntelService;
  private _repoService?: RepoService;
  private _reviewService?: ReviewService;
  private _skillsService?: SkillsService;
  private _conventionsService?: ConventionsService;
  private _settingsService?: SettingsService;
  private _workspaceService?: WorkspaceService;

  constructor(config: AppConfig, db: Db, private overrides: ContainerOverrides = {}) {
    this.config = config;
    this.db = db;
    this.secrets = overrides.secrets ?? new LocalSecretsProvider(config.secretsPath);
    this.auth = overrides.auth ?? new LocalNoAuthProvider(db);
    this.runBus = runBus;
    this.jobs = new JobRunner(db);
  }

  get git(): GitClient {
    if (this.overrides.git) return this.overrides.git;
    this._git ??= new SimpleGitClient(this.config.cloneDir, {
      getToken: () => this.secrets.get('GITHUB_TOKEN'),
    });
    return this._git;
  }

  get agentsRepo(): DrizzleAgentsRepository {
    return (this._agentsRepo ??= new DrizzleAgentsRepository(this.db));
  }

  get agentsService(): AgentsService {
    return (this._agentsService ??= new AgentsService({
      agents: this.agentsRepo,
      skills: this.skillsRepo,
      llm: (provider) => this.llm(provider),
    }));
  }

  get skillsRepo(): DrizzleSkillsRepository {
    return (this._skillsRepo ??= new DrizzleSkillsRepository(this.db));
  }

  get skillsService(): SkillsService {
    return (this._skillsService ??= new SkillsService({
      skills: this.skillsRepo,
      archive: new ZipArchiveReader(),
      now: () => new Date(),
    }));
  }

  get conventionsService(): ConventionsService {
    return (this._conventionsService ??= new ConventionsService({
      conventions: new DrizzleConventionsRepository(this.db),
      repoIntel: this.repoIntel,
      checkout: checkoutFiles,
      llm: (provider) => this.llm(provider),
      resolveModel: (workspaceId) => this.settingsService.resolveFeatureModel(workspaceId, 'conventions'),
    }));
  }

  get repoService(): RepoService {
    return (this._repoService ??= new RepoService({
      repos: new DrizzleRepoRepository(this.db),
      git: this.git,
      jobs: this.jobs,
    }));
  }

  get reviewService(): ReviewService {
    return (this._reviewService ??= new ReviewService({
      reviews: new DrizzleReviewRepository(this.db),
      agents: this.agentsRepo,
      git: this.git,
      llm: (provider) => this.llm(provider),
      repoIntel: this.repoIntel,
      skills: this.skillsRepo,
      tokenizer: this.tokenizer,
      runBus: this.runBus,
    }));
  }

  get pullsService(): PullsService {
    return (this._pullsService ??= new PullsService({
      pulls: new DrizzlePullsRepository(this.db),
      github: () => this.github(),
      now: () => new Date(),
    }));
  }

  get settingsService(): SettingsService {
    return (this._settingsService ??= new SettingsService({
      repository: new DrizzleSettingsRepository(this.db),
      secrets: this.secrets,
      github: async (key) => (key ? this.githubWithToken(key) : this.github()),
      llm: (provider, key) => (key ? this.llmWithKey(provider, key) : this.llm(provider)),
      onSecretsChanged: () => this.invalidateSecretCaches(),
    }));
  }

  get workspaceService(): WorkspaceService {
    return (this._workspaceService ??= new WorkspaceService({
      repository: new DrizzleWorkspaceRepository(this.db),
      cloneDir: this.config.cloneDir,
    }));
  }

  get codeIndex(): CodeIndex {
    if (this.overrides.codeIndex) return this.overrides.codeIndex;
    this._codeIndex ??= new RipgrepCodeIndex(this.git);
    return this._codeIndex;
  }

  /**
   * The repo-intel facade (T1.1). All higher-level features (reviews,
   * blast/onboarding migrations, phantom-gate) code against this interface.
   * Tests inject a mock via `ContainerOverrides.repoIntel`.
   */
  get repoIntel(): RepoIntel {
    return this.overrides.repoIntel ?? this.repoIntelService;
  }

  /** The indexer behind the facade: job handlers and manual resync. */
  get repoIntelService(): RepoIntelService {
    return (this._repoIntelService ??= new RepoIntelService({
      repository: new DrizzleRepoIntelRepository(this.db),
      git: this.git,
      codeIndex: this.codeIndex,
      parser: codeParser,
      depgraph: this.depgraph,
      tokenizer: this.tokenizer,
      jobs: this.jobs,
      enabled: this.config.repoIntelEnabled,
    }));
  }

  /** Import-graph builder (dependency-cruiser). T3 indexer pipeline only. */
  get depgraph(): DepGraph {
    if (this.overrides.depgraph) return this.overrides.depgraph;
    this._depgraph ??= new DepCruiseGraph();
    return this._depgraph;
  }

  /** Token counter (js-tiktoken) for the repo-map budget search. */
  get tokenizer(): Tokenizer {
    if (this.overrides.tokenizer) return this.overrides.tokenizer;
    this._tokenizer ??= new TiktokenTokenizer();
    return this._tokenizer;
  }

  /**
   * Live OpenRouter pricing for cost attribution. The lister builds a bare
   * OpenRouter provider just for `/models` (no estimator needed) and degrades to
   * `[]` when no key is configured; the static `estimateCost` table is the
   * fallback for OpenAI/Anthropic and a cold/cold-failed cache.
   */
  get priceBook(): PriceBook {
    this._priceBook ??= new PriceBook(async () => {
      try {
        const key = await this.secrets.get('OPENROUTER_API_KEY');
        if (!key) return [];
        return await new OpenRouterProvider(key).listModels();
      } catch {
        return [];
      }
    }, estimateCost);
    return this._priceBook;
  }

  async github(): Promise<GitHubClient> {
    if (this.overrides.github) return this.overrides.github;
    if (this._github) return this._github;
    const token = await this.secrets.get('GITHUB_TOKEN');
    if (!token) throw new ConfigError('GITHUB_TOKEN is not configured');
    this._github = new OctokitGitHubClient(token);
    return this._github;
  }

  /** Resolve an LLM provider by id; constructs from the secret key, cached. */
  async llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    const cached = this.llmCache.get(id);
    if (cached) return cached;
    const provider = await this.buildLlm(id);
    this.llmCache.set(id, provider);
    return provider;
  }

  /**
   * S11 (security hardening) — a provider built from a CANDIDATE key,
   * neither read from nor written to the secrets store and not cached. Used
   * by "Test connection" so a typo is verified before it can overwrite a
   * working key.
   */
  async llmWithKey(id: 'openai' | 'anthropic' | 'openrouter', key: string): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    return this.buildLlm(id, key);
  }

  /** S11 — a GitHub client for a candidate token, not persisted or cached. */
  githubWithToken(token: string): GitHubClient {
    return this.overrides.github ?? new OctokitGitHubClient(token);
  }

  private async buildLlm(
    id: 'openai' | 'anthropic' | 'openrouter',
    keyOverride?: string,
  ): Promise<LLMProvider> {
    if (id === 'openai') {
      const key = keyOverride ?? (await this.secrets.get('OPENAI_API_KEY'));
      if (!key) throw new ConfigError('OPENAI_API_KEY is not configured');
      return new OpenAIProvider(key);
    }
    if (id === 'openrouter') {
      // Single OpenRouter provider lives in reviewer-core (shared with the CI
      // runner); inject the PriceBook so cost attribution uses LIVE OpenRouter
      // prices (with the static table as a fallback) rather than a hardcoded one.
      const key = keyOverride ?? (await this.secrets.get('OPENROUTER_API_KEY'));
      if (!key) throw new ConfigError('OPENROUTER_API_KEY is not configured');
      return new OpenRouterProvider(key, {
        estimateCost: (model, tokensIn, tokensOut) =>
          this.priceBook.estimate(model, tokensIn, tokensOut),
      });
    }
    const key = keyOverride ?? (await this.secrets.get('ANTHROPIC_API_KEY'));
    if (!key) throw new ConfigError('ANTHROPIC_API_KEY is not configured');
    return new AnthropicProvider(key);
  }

  async embedder(): Promise<Embedder> {
    // Injected embedders (tests) always win. Otherwise embeddings are gated by
    // config: when disabled we throw BEFORE constructing the OpenAI client, so
    // the app makes ZERO OpenAI requests. All callers wrap this in try/catch and
    // degrade gracefully (memory/RAG simply returns no hits).
    if (this.overrides.embedder) return this.overrides.embedder;
    if (!this.config.embeddingsEnabled) {
      throw new ConfigError('Embeddings are disabled (set EMBEDDINGS_ENABLED=true to enable memory/RAG)');
    }
    if (this._embedder) return this._embedder;
    const openai = await this.llm('openai');
    this._embedder = new OpenAIEmbedder(openai);
    return this._embedder;
  }

  /**
   * Drop cached provider clients so the next resolve picks up changed secrets.
   * Call after persisting a new API key/PAT via SecretsProvider.set.
   */
  invalidateSecretCaches(): void {
    this.llmCache.clear();
    this._github = undefined;
    this._embedder = undefined;
  }
}
