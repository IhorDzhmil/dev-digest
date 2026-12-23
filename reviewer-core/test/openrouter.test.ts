import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import type { LlmCallEvent } from '@devdigest/shared';
import { OpenRouterProvider } from '../src/llm/openrouter.js';

/** A chat-completions body whose message content is `content`. */
function completion(content: string, finishReason = 'stop'): Response {
  return new Response(
    JSON.stringify({
      id: 'x',
      object: 'chat.completion',
      created: 0,
      model: 'm',
      choices: [{ index: 0, finish_reason: finishReason, message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

const Schema = z.object({ ok: z.boolean() });
const request = { model: 'm', schema: Schema, schemaName: 'S', messages: [{ role: 'user' as const, content: 'hi' }] };

describe('OpenRouterProvider onEvent', () => {
  it('reports every HTTP try, the SDK retry included, and each parse round', async () => {
    const sentHeaders: Record<string, string>[] = [];
    const replies = [
      () => new Response('{"error":"busy"}', { status: 500, headers: { 'retry-after-ms': '1' } }),
      () => completion('not json'),
      () => completion('{"ok":true}'),
    ];
    const provider = new OpenRouterProvider('key', {
      maxRetries: 1,
      fetch: async (_url, init) => {
        sentHeaders.push({ ...(init?.headers as Record<string, string>) });
        return replies.shift()!();
      },
    });

    const events: LlmCallEvent[] = [];
    const result = await provider.completeStructured({ ...request, onEvent: (e) => events.push(e) });

    expect(result.data).toEqual({ ok: true });
    expect(events).toEqual([
      { type: 'http_request', attempt: 1, httpTry: 1 },
      { type: 'http_response', attempt: 1, httpTry: 1, status: 500 },
      { type: 'http_request', attempt: 1, httpTry: 2 },
      { type: 'http_response', attempt: 1, httpTry: 2, status: 200 },
      { type: 'attempt_done', attempt: 1, tokensIn: 10, tokensOut: 5, parsed: false, finishReason: 'stop' },
      { type: 'http_request', attempt: 2, httpTry: 1 },
      { type: 'http_response', attempt: 2, httpTry: 1, status: 200 },
      { type: 'attempt_done', attempt: 2, tokensIn: 10, tokensOut: 5, parsed: true, finishReason: 'stop' },
    ]);
    // The correlation header never leaves the process.
    expect(sentHeaders.every((h) => !('x-devdigest-call' in h))).toBe(true);
  });

  it('reports a transport error, and a throwing listener does not break the call', async () => {
    let calls = 0;
    const provider = new OpenRouterProvider('key', {
      maxRetries: 1,
      fetch: async () => {
        calls++;
        if (calls === 1) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        return completion('{"ok":true}');
      },
    });
    const types: string[] = [];
    const result = await provider.completeStructured({
      ...request,
      onEvent: (e) => {
        types.push(e.type);
        throw new Error('listener bug');
      },
    });
    expect(result.data).toEqual({ ok: true });
    expect(types).toEqual(['http_request', 'http_error', 'http_request', 'http_response', 'attempt_done']);
  });

  it('sends no correlation header when nobody listens', async () => {
    const sentHeaders: Record<string, string>[] = [];
    const provider = new OpenRouterProvider('key', {
      fetch: async (_url, init) => {
        sentHeaders.push({ ...(init?.headers as Record<string, string>) });
        return completion('{"ok":true}');
      },
    });
    await provider.completeStructured(request);
    expect(sentHeaders).toHaveLength(1);
    expect('x-devdigest-call' in sentHeaders[0]!).toBe(false);
  });

  it('finds the call in a Headers instance too, and strips the correlation header', async () => {
    const sent: Record<string, string>[] = [];
    const provider = new OpenRouterProvider('key');
    const events: LlmCallEvent[] = [];
    provider['listeners'].set('7', { attempt: 1, emit: (e: LlmCallEvent) => events.push(e) });
    const observed = provider['observedFetch'](async (_url, init) => {
      sent.push(init?.headers as Record<string, string>);
      return completion('{"ok":true}');
    });

    await observed('https://x.test', {
      headers: new Headers({ 'x-devdigest-call': '7', 'x-stainless-retry-count': '1', authorization: 'Bearer k' }),
    });

    expect(events).toEqual([
      { type: 'http_request', attempt: 1, httpTry: 2 },
      { type: 'http_response', attempt: 1, httpTry: 2, status: 200 },
    ]);
    expect(sent[0]).toEqual({ 'x-stainless-retry-count': '1', authorization: 'Bearer k' });
  });

  describe('output cut off at maxTokens (finish_reason=length)', () => {
    const runaway = '{"ok": ' + ' '.repeat(50);
    const bodies = () => {
      const sent: { messages: { role: string; content: string }[]; max_tokens?: number }[] = [];
      return { sent, record: (init?: RequestInit) => sent.push(JSON.parse(String(init?.body))) };
    };

    it('retries once with the original messages, not a repair prompt with the runaway output', async () => {
      const { sent, record } = bodies();
      const replies = [() => completion(runaway, 'length'), () => completion('{"ok":true}')];
      const provider = new OpenRouterProvider('key', {
        fetch: async (_url, init) => {
          record(init);
          return replies.shift()!();
        },
      });
      const events: LlmCallEvent[] = [];
      const result = await provider.completeStructured({ ...request, maxTokens: 100, onEvent: (e) => events.push(e) });

      expect(result.data).toEqual({ ok: true });
      expect(sent).toHaveLength(2);
      expect(sent[1]!.messages).toEqual(request.messages);
      expect(sent[1]!.max_tokens).toBe(100);
      expect(events.find((e) => e.type === 'attempt_done')).toMatchObject({ parsed: false, finishReason: 'length' });
    });

    it('gives up with a clear error when the fresh try is cut off too', async () => {
      const { sent, record } = bodies();
      const provider = new OpenRouterProvider('key', {
        fetch: async (_url, init) => {
          record(init);
          return completion(runaway, 'length');
        },
      });
      await expect(provider.completeStructured(request)).rejects.toThrow(/hit max_tokens \(finish_reason=length/);
      expect(sent).toHaveLength(2);
    });
  });
});
