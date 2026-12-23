import type {
  ConventionCandidate,
  ConventionList,
  ConventionScanResult,
  CreateSkillFromConventions,
  FeatureModelChoice,
  LLMProvider,
  LlmCallEvent,
  Skill,
} from '@devdigest/shared';
import { AppError, ExternalServiceError, NotFoundError, ValidationError } from '../../platform/errors.js';
import {
  buildConventionsSkillBody,
  checkCandidates,
  isRootConfigFile,
  skillRulesFromBody,
  truncateForPrompt,
  type RawConvention,
  type SentFile,
} from './domain.js';
import { CONVENTION_SCHEMA_NAME, ConventionExtraction, buildExtractionMessages } from './prompt.js';
import type { CheckoutFiles, ConventionIntel, ConventionsRepository, NewConvention, ScanLog } from './ports.js';

export interface ConventionsDeps {
  conventions: ConventionsRepository;
  repoIntel: ConventionIntel;
  checkout: CheckoutFiles;
  llm: (provider: LLMProvider['id']) => Promise<LLMProvider>;
  /** The model chosen for the `conventions` feature in this workspace. */
  resolveModel: (workspaceId: string) => Promise<FeatureModelChoice>;
}

/** How many ranked source files one scan samples. */
const SAMPLE_FILES = 12;
/** One model call can take 30-90 s; the scan route waits this long. */
const SCAN_TIMEOUT_MS = 120_000;
/**
 * Output cap of the scan call. A full answer is 1-3k tokens; without a cap a model that loops
 * in JSON mode writes until its own maximum (seen: 131k tokens, 7.6 min, on deepseek-v4-flash).
 */
const SCAN_MAX_TOKENS = 8_000;
/**
 * Most known rules sent in the prompt. A rule left out may come back from the model; the
 * repository still skips it when it already exists in the repo, so only the prompt is capped.
 */
const MAX_KNOWN_RULES = 200;

/** Used when the caller passes no logger. */
const SILENT: ScanLog = { info: () => {}, warn: () => {} };

/** Conventions: scan a repo, keep the checked candidates, turn accepted ones into a skill. */
export class ConventionsService {
  constructor(private deps: ConventionsDeps) {}

  async list(workspaceId: string, repoId: string): Promise<ConventionList> {
    await this.repo(workspaceId, repoId);
    const items = await this.deps.conventions.list(workspaceId, repoId);
    return { items, scanned_at: newestCreatedAt(items) };
  }

  /** `log` receives the scan's progress: start, every LLM try, and the outcome. */
  async scan(workspaceId: string, repoId: string, log: ScanLog = SILENT): Promise<ConventionScanResult> {
    const repo = await this.repo(workspaceId, repoId);
    const samples = repo.clonePath
      ? await this.deps.repoIntel.getConventionSamples(repoId, SAMPLE_FILES)
      : [];
    if (!repo.clonePath || samples.length === 0) {
      throw notIndexed();
    }
    const clone = repo.clonePath;
    // The commit the model reads is the one the index was built from.
    const commitSha = (await this.deps.repoIntel.getIndexState(repoId)).lastIndexedSha || null;

    const sent: SentFile[] = [];
    for (const path of samples) {
      const content = await this.deps.checkout.read(clone, path);
      if (content !== null) sent.push({ path, content: truncateForPrompt(content) });
    }
    const sampleFiles = sent.length;
    // Samples listed by the index but missing on disk: the configs alone are no evidence to scan.
    if (sampleFiles === 0) throw notIndexed();
    for (const name of (await this.deps.checkout.listRoot(clone)).filter(isRootConfigFile)) {
      const content = await this.deps.checkout.read(clone, name);
      if (content !== null) sent.push({ path: name, content: truncateForPrompt(content) });
    }

    // Every candidate of the repo is known, pending ones too: a re-scan adds, it does not replace.
    // Pending ones only grow across re-scans, so the list is capped: accepted and skill rules first.
    const existing = await this.deps.conventions.list(workspaceId, repoId);
    const knownRules = [
      ...existing.filter((c) => c.accepted).map((c) => c.rule),
      ...(await this.deps.conventions.listConventionSkillBodies(workspaceId)).flatMap(skillRulesFromBody),
      ...existing.filter((c) => !c.accepted).map((c) => c.rule),
    ].slice(0, MAX_KNOWN_RULES);

    // Nothing is written before the model answers: a failure leaves the list as it was.
    const extracted = await this.callModel(workspaceId, sent, knownRules, { repoId, log });
    const checked = checkCandidates(extracted, sent, knownRules);
    const kept = checked.kept;

    const added = await this.deps.conventions.addCandidates(
      workspaceId,
      repoId,
      kept.map((c): NewConvention => ({
        rule: c.rule,
        category: c.category,
        evidencePath: c.evidence_path,
        evidenceSnippet: c.evidence_snippet,
        evidenceStartLine: c.evidence_start_line,
        evidenceEndLine: c.evidence_end_line,
        confidence: c.confidence,
        commitSha,
      })),
    );
    // A rule another scan added meanwhile is skipped by the repository: count it as dropped too.
    const dropped = checked.dropped + (kept.length - added);
    const items = await this.deps.conventions.list(workspaceId, repoId);
    log.info(
      {
        repoId,
        returned: extracted.length,
        kept: kept.length,
        dropped,
        added,
        pendingKept: existing.filter((c) => !c.accepted).length,
        total: items.length,
      },
      'conventions scan: saved',
    );
    return { items, sample_files: sampleFiles, dropped };
  }

  async update(workspaceId: string, id: string, accepted: boolean): Promise<ConventionCandidate> {
    return found(await this.deps.conventions.setAccepted(workspaceId, id, accepted));
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    if (!(await this.deps.conventions.delete(workspaceId, id))) {
      throw new NotFoundError('Convention not found');
    }
  }

  /** A skill from accepted candidates of this repo, in the order of `convention_ids`. */
  async createSkill(
    workspaceId: string,
    repoId: string,
    input: CreateSkillFromConventions,
  ): Promise<Skill> {
    const repo = await this.repo(workspaceId, repoId);
    const ids = input.convention_ids;
    const byId = new Map(
      (await this.deps.conventions.listByIds(workspaceId, repoId, ids)).map((c) => [c.id, c]),
    );
    const chosen: ConventionCandidate[] = [];
    for (const id of ids) {
      const candidate = byId.get(id);
      if (!candidate || !candidate.accepted) {
        throw new ValidationError('Only accepted conventions of this repo can be used');
      }
      chosen.push(candidate);
    }

    const name = input.name.trim();
    const skill = await this.deps.conventions.createSkillAndConsume(
      workspaceId,
      repoId,
      {
        name,
        description: (input.description ?? '').trim(),
        body: buildConventionsSkillBody({ name, repoFullName: repo.fullName }, chosen),
        evidenceFiles: [...new Set(chosen.map((c) => c.evidence_path))],
      },
      ids,
    );
    if (!skill) throw new ValidationError('The conventions changed; reload and try again');
    return skill;
  }

  /** The one structured call of a scan. Any failure becomes a 502 with its reason. */
  private async callModel(
    workspaceId: string,
    files: SentFile[],
    knownRules: string[],
    ctx: { repoId: string; log: ScanLog },
  ): Promise<RawConvention[]> {
    const { repoId, log } = ctx;
    const started = performance.now();
    const elapsedMs = () => Math.round(performance.now() - started);
    let model: string | undefined;
    try {
      const choice = await this.deps.resolveModel(workspaceId);
      model = choice.model;
      const provider = await this.deps.llm(choice.provider);
      const messages = buildExtractionMessages({ files, knownRules });
      log.info(
        {
          repoId,
          provider: choice.provider,
          model: choice.model,
          files: files.length,
          promptBytes: messages.reduce((n, m) => n + Buffer.byteLength(m.content), 0),
          knownRules: knownRules.length,
          timeoutMs: SCAN_TIMEOUT_MS,
          maxTokens: SCAN_MAX_TOKENS,
        },
        'conventions scan: model call started',
      );
      const result = await provider.completeStructured({
        model: choice.model,
        schema: ConventionExtraction,
        schemaName: CONVENTION_SCHEMA_NAME,
        messages,
        timeoutMs: SCAN_TIMEOUT_MS,
        maxTokens: SCAN_MAX_TOKENS,
        onEvent: (event) => logLlmEvent(log, repoId, event, elapsedMs()),
      });
      log.info(
        {
          repoId,
          model: result.model,
          elapsedMs: elapsedMs(),
          attempts: result.attempts,
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          costUsd: result.costUsd,
        },
        'conventions scan: model call finished',
      );
      return result.data.conventions;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      log.warn({ repoId, model, elapsedMs: elapsedMs(), reason }, 'conventions scan: model call failed');
      if (err instanceof AppError) throw err;
      throw new ExternalServiceError(`Convention scan failed: ${reason}`);
    }
  }

  private async repo(workspaceId: string, repoId: string) {
    const repo = await this.deps.conventions.findRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }
}

/** Newest `created_at` (ISO strings sort by time); null when there are no candidates. */
function newestCreatedAt(items: ConventionCandidate[]): string | null {
  return items.reduce<string | null>((max, c) => (max === null || c.created_at > max ? c.created_at : max), null);
}

/** One line per HTTP try and parse round; errors and non-2xx answers as warnings. */
function logLlmEvent(log: ScanLog, repoId: string, event: LlmCallEvent, elapsedMs: number): void {
  const fields = { repoId, elapsedMs, ...event };
  if (event.type === 'http_error' || (event.type === 'http_response' && event.status >= 400)) {
    log.warn(fields, `conventions scan: llm ${event.type}`);
  } else {
    log.info(fields, `conventions scan: llm ${event.type}`);
  }
}

function notIndexed(): AppError {
  return new AppError('not_indexed', 'Repo is not indexed yet', 409);
}

function found(candidate: ConventionCandidate | undefined): ConventionCandidate {
  if (!candidate) throw new NotFoundError('Convention not found');
  return candidate;
}
