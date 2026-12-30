import type {
  ConnTestProvider,
  ConnTestResult,
  FeatureModelChoice,
  FeatureModelId,
  GitHubClient,
  LLMProvider,
  Provider,
  SecretsProvider,
  SecretsStatus,
  Settings,
} from '@devdigest/shared';
import { GITHUB_PROVIDER, SECRET_KEY_BY_PROVIDER } from './constants.js';
import { defaultFeatureModel, featureModelOverride } from './feature-models.js';
import type { SettingsRepository } from './ports.js';

export interface SettingsDeps {
  repository: SettingsRepository;
  secrets: SecretsProvider;
  /** GitHub client for a candidate token, or for the stored one when omitted. */
  github: (candidateKey?: string) => Promise<GitHubClient>;
  /** LLM provider for a candidate key, or for the stored one when omitted. */
  llm: (provider: Provider, candidateKey?: string) => Promise<LLMProvider>;
  /** Called after a key is saved, so cached clients pick it up. */
  onSecretsChanged: () => void;
}

export class SettingsService {
  constructor(private deps: SettingsDeps) {}

  get(workspaceId: string): Promise<Settings> {
    return this.deps.repository.getAll(workspaceId);
  }

  async update(
    workspaceId: string,
    userId: string,
    values: Record<string, unknown>,
  ): Promise<Settings> {
    await this.deps.repository.save(workspaceId, userId, values);
    return this.deps.repository.getAll(workspaceId);
  }

  /** Which provider keys are configured — booleans only, never the values. */
  async secretsStatus(): Promise<SecretsStatus> {
    const entries = await Promise.all(
      (Object.entries(SECRET_KEY_BY_PROVIDER) as [keyof SecretsStatus, string][]).map(
        async ([provider, key]) =>
          [provider, Boolean(await this.deps.secrets.get(key))] as const,
      ),
    );
    return Object.fromEntries(entries) as SecretsStatus;
  }

  /**
   * Check a provider key with a cheap live call.
   *
   * S11 (security hardening): a candidate key is verified with a throwaway
   * client FIRST and persisted only if the check passes — a typo must never
   * overwrite the working key in ~/.devdigest/secrets.json.
   */
  async testConnection(provider: ConnTestProvider, key?: string): Promise<ConnTestResult> {
    const { secrets } = this.deps;
    if (key && !secrets.set) {
      return { provider, ok: false, message: 'Secrets backend is read-only' };
    }
    let message: string;
    try {
      message = await this.checkConnection(provider, key);
    } catch (err) {
      const raw = (err as Error).message;
      // Provider SDK errors can echo the key back; never return it.
      const safe = key ? raw.split(key).join('[redacted]') : raw;
      return { provider, ok: false, message: key ? `${safe} — key not saved` : safe };
    }
    if (key) {
      try {
        await secrets.set!(SECRET_KEY_BY_PROVIDER[provider], key);
        this.deps.onSecretsChanged();
      } catch (err) {
        return {
          provider,
          ok: false,
          message: `Key verified but could not be saved: ${(err as Error).message}`,
        };
      }
    }
    return { provider, ok: true, message };
  }

  private async checkConnection(provider: ConnTestProvider, key?: string): Promise<string> {
    if (provider === GITHUB_PROVIDER) {
      const login = await (await this.deps.github(key)).currentLogin();
      return `Connected as @${login}`;
    }
    const models = await (await this.deps.llm(provider, key)).listModels();
    return `OK — ${models.length} models available`;
  }

  /**
   * The workspace's model for a feature, or `undefined` when unset/invalid. For
   * callers that keep their own dynamic default; others use `resolveFeatureModel`.
   */
  async getFeatureModelOverride(
    workspaceId: string,
    id: FeatureModelId,
  ): Promise<FeatureModelChoice | undefined> {
    return featureModelOverride(await this.deps.repository.getAll(workspaceId), id);
  }

  /** Resolve `id` to a concrete provider+model: workspace override, else registry default. */
  async resolveFeatureModel(workspaceId: string, id: FeatureModelId): Promise<FeatureModelChoice> {
    return (await this.getFeatureModelOverride(workspaceId, id)) ?? defaultFeatureModel(id);
  }
}
