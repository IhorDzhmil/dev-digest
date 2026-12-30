import OpenAI from 'openai';
// The fetch the SDK uses by default (node-fetch + keep-alive agent on Node). Wrapping it, not
// the global fetch, keeps the transport unchanged when we observe requests.
import { fetch as sdkFetch } from 'openai/_shims/index';
import type {
  LLMProvider,
  ModelInfo,
  CompletionRequest,
  CompletionResult,
  StructuredRequest,
  StructuredResult,
  LlmCallEvent,
} from '@devdigest/shared';
import { toJsonSchema, parseWithRepair } from './structured.js';

/**
 * The single OpenAI-compatible structured provider, owned by the engine because
 * BOTH consumers need it: the CI runner (the GitHub Action runs reviewer-core
 * directly) and the studio server's openrouter path. Centralizing it here means
 * session grouping, the no-choices guard, request timeouts, and the
 * parse-with-repair loop live in ONE place instead of being duplicated.
 *
 * OpenRouter is OpenAI-compatible, so we drive it with the OpenAI SDK pointed at
 * its baseURL. Only completeStructured is needed by reviewPullRequest; the rest
 * are stubs. Cost attribution is INJECTED (`estimateCost`) so the engine stays
 * free of a pricing table — the server passes its own, the runner passes none.
 */

const NOT_SUPPORTED = 'OpenRouterProvider only implements completeStructured';

/** Tags a request so the shared fetch wrapper can find its listener; stripped before sending. */
const CALL_HEADER = 'x-devdigest-call';
/** Set by the OpenAI SDK on every HTTP try: 0 on the first, then 1, 2, … on its own retries. */
const RETRY_COUNT_HEADER = 'x-stainless-retry-count';

type FetchFn = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;
type CallListener = { attempt: number; emit: (event: LlmCallEvent) => void };

export interface OpenRouterProviderOptions {
  /** OpenAI-compatible base URL (default: OpenRouter). */
  baseURL?: string;
  /** Provider id for traces/gating (default 'openrouter'). */
  id?: 'openai' | 'openrouter';
  /** Per-request timeout (ms) — the SDK retries on timeout/5xx/429 with backoff. */
  timeoutMs?: number;
  maxRetries?: number;
  /** Injected cost estimator; returns USD or null when the model is unknown. */
  estimateCost?: (model: string, tokensIn: number, tokensOut: number) => number | null;
  /** HTTP transport (tests inject a fake); default: the global fetch. */
  fetch?: FetchFn;
}

export class OpenRouterProvider implements LLMProvider {
  readonly id: 'openai' | 'openrouter';
  private client: OpenAI;
  private baseURL: string;
  private apiKey: string;
  private estimateCost?: OpenRouterProviderOptions['estimateCost'];
  /** Listeners of in-flight calls that asked for `onEvent`, by call id. */
  private listeners = new Map<string, CallListener>();
  private nextCallId = 0;

  constructor(apiKey: string, opts: OpenRouterProviderOptions = {}) {
    this.id = opts.id ?? 'openrouter';
    this.apiKey = apiKey;
    this.baseURL = opts.baseURL ?? 'https://openrouter.ai/api/v1';
    this.estimateCost = opts.estimateCost;
    this.client = new OpenAI({
      apiKey,
      baseURL: this.baseURL,
      timeout: opts.timeoutMs ?? 90_000,
      maxRetries: opts.maxRetries ?? 2,
      fetch: this.observedFetch(opts.fetch ?? (sdkFetch as unknown as FetchFn)),
    });
  }

  /**
   * Wraps the transport so every HTTP try, including the SDK's own hidden
   * retries, reaches the `onEvent` of the call that made it. Calls without a
   * listener pass through untouched.
   */
  private observedFetch(base: FetchFn): FetchFn {
    return async (url, init) => {
      // Normalised: `RequestInit.headers` may be a plain record, a Headers instance or [k, v] pairs.
      const headers = new Headers(init?.headers);
      const callId = headers.get(CALL_HEADER);
      const listener = callId ? this.listeners.get(callId) : undefined;
      if (!callId || !listener) return base(url, init);

      headers.delete(CALL_HEADER);
      // Sent as a plain record, the shape the SDK hands its transport.
      const sent: Record<string, string> = {};
      headers.forEach((value, key) => {
        sent[key] = value;
      });
      const httpTry = Number(headers.get(RETRY_COUNT_HEADER) ?? 0) + 1;
      const attempt = listener.attempt;
      listener.emit({ type: 'http_request', attempt, httpTry });
      try {
        const res = await base(url, { ...init, headers: sent });
        listener.emit({ type: 'http_response', attempt, httpTry, status: res.status });
        return res;
      } catch (err) {
        const error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        listener.emit({ type: 'http_error', attempt, httpTry, error });
        throw err;
      }
    };
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    if (!req.onEvent) return this.runStructured(req, undefined);
    const callId = String(++this.nextCallId);
    const onEvent = req.onEvent;
    // A listener must never break the call it observes.
    const listener: CallListener = {
      attempt: 1,
      emit: (event) => {
        try {
          onEvent(event);
        } catch {
          /* ignore */
        }
      },
    };
    this.listeners.set(callId, listener);
    try {
      return await this.runStructured(req, { callId, listener });
    } finally {
      this.listeners.delete(callId);
    }
  }

  private async runStructured<T>(
    req: StructuredRequest<T>,
    observed: { callId: string; listener: CallListener } | undefined,
  ): Promise<StructuredResult<T>> {
    const jsonSchema = toJsonSchema(req.schema, req.schemaName);
    const maxRetries = req.maxRetries ?? 2;
    let messages = [...req.messages];
    // One fresh retry when the output was cut off at maxTokens (see below).
    let freshRetried = false;
    let tokensIn = 0;
    let tokensOut = 0;
    let costFromApi: number | null = null;
    let lastRaw = '';

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      if (observed) observed.listener.attempt = attempt;
      const res = await this.client.chat.completions.create({
        model: req.model,
        messages,
        temperature: req.temperature ?? 0,
        ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
        response_format: {
          type: 'json_schema',
          json_schema: { name: req.schemaName, schema: jsonSchema.schema, strict: true },
        },
        // OpenRouter session grouping — extra body field (spread is exempt from
        // excess-property checks). Only sent when talking to OpenRouter.
        ...(this.id === 'openrouter' && req.sessionId ? { session_id: req.sessionId } : {}),
        // OpenRouter usage accounting — ask it to return the REAL generation
        // cost (USD) in `usage.cost`, instead of estimating from a price book.
        ...(this.id === 'openrouter' ? { usage: { include: true } } : {}),
      }, observed ? { headers: { [CALL_HEADER]: observed.callId } } : undefined);

      // OpenRouter can return HTTP 200 with no `choices` (an upstream provider
      // error / moderation / free-tier limit in the body) — surface it.
      const choice = res.choices?.[0];
      if (!choice) {
        const errMsg = (res as unknown as { error?: { message?: string } }).error?.message;
        throw new Error(`OpenRouter returned no choices for ${req.schemaName}${errMsg ? `: ${errMsg}` : ''}`);
      }
      lastRaw = choice.message?.content ?? '';
      tokensIn += res.usage?.prompt_tokens ?? 0;
      tokensOut += res.usage?.completion_tokens ?? 0;
      // `usage.cost` is an OpenRouter extension (USD), absent from the OpenAI SDK type.
      const apiCost = (res.usage as { cost?: number } | null | undefined)?.cost;
      if (typeof apiCost === 'number') costFromApi = (costFromApi ?? 0) + apiCost;

      const parsed = parseWithRepair(req.schema, lastRaw);
      const finishReason = choice.finish_reason ?? null;
      observed?.listener.emit({
        type: 'attempt_done',
        attempt,
        tokensIn: res.usage?.prompt_tokens ?? 0,
        tokensOut: res.usage?.completion_tokens ?? 0,
        parsed: parsed.ok,
        finishReason,
      });
      if (parsed.ok) {
        return {
          data: parsed.data,
          model: req.model,
          tokensIn,
          tokensOut,
          costUsd: costFromApi ?? this.estimateCost?.(req.model, tokensIn, tokensOut) ?? null,
          raw: lastRaw,
          attempts: attempt,
        };
      }
      if (finishReason === 'length') {
        // The output ran into maxTokens (a model can loop on whitespace or repeated text in
        // JSON mode). Asking it to repair that output would send the whole runaway back as
        // the prompt: start over from the original messages once instead, then give up.
        if (freshRetried || attempt > maxRetries) {
          throw new Error(
            `OpenRouter output for ${req.schemaName} hit max_tokens (finish_reason=length, ${tokensOut} tokens out)`,
          );
        }
        freshRetried = true;
        messages = [...req.messages];
        continue;
      }
      messages.push({ role: 'assistant', content: lastRaw });
      messages.push({ role: 'user', content: parsed.repromptMessage });
    }
    throw new Error(`OpenRouter structured output failed schema validation for ${req.schemaName}`);
  }

  /**
   * List models with pricing from the OpenRouter `/models` endpoint (the OpenAI
   * SDK's models.list strips the `pricing` field, so we fetch raw). Prices are
   * converted from per-token to USD per 1M tokens; cheapest output first.
   */
  async listModels(): Promise<ModelInfo[]> {
    const res = await fetch(`${this.baseURL}/models`, {
      headers: { Authorization: `Bearer ${this.apiKey}` },
    });
    if (!res.ok) throw new Error(`OpenRouter /models returned ${res.status}`);
    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        name?: string;
        context_length?: number;
        pricing?: { prompt?: string; completion?: string };
      }>;
    };
    const models: ModelInfo[] = (json.data ?? []).map((m) => {
      const prompt = Number(m.pricing?.prompt);
      const completion = Number(m.pricing?.completion);
      // OpenRouter uses -1 as a sentinel for variable-priced router pseudo-models
      // (openrouter/auto etc.) — treat negatives as "unknown" so they don't show
      // as $-1000000 and don't sort to the top of the cheapest list.
      const pricing =
        Number.isFinite(prompt) && Number.isFinite(completion) && prompt >= 0 && completion >= 0
          ? { promptPerM: prompt * 1_000_000, completionPerM: completion * 1_000_000 }
          : null;
      return {
        id: m.id,
        provider: 'openrouter' as const,
        label: m.name ?? null,
        pricing,
        contextLength: m.context_length ?? null,
      };
    });
    return models.sort(
      (a, b) => (a.pricing?.completionPerM ?? Infinity) - (b.pricing?.completionPerM ?? Infinity),
    );
  }
  async complete(_req: CompletionRequest): Promise<CompletionResult> {
    throw new Error(NOT_SUPPORTED);
  }
  async embed(_texts: string[]): Promise<number[][]> {
    throw new Error(NOT_SUPPORTED);
  }
}
