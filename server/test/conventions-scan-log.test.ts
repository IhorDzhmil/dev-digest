import { describe, it, expect } from 'vitest';
import type { LLMProvider, StructuredRequest } from '@devdigest/shared';
import { ConventionsService, type ConventionsDeps } from '../src/modules/conventions/service.js';
import type { ConventionsRepository, ScanLog } from '../src/modules/conventions/ports.js';

/** Hermetic: in-memory deps, an LLM stub that reports one HTTP try. */
function setup(llm: Partial<LLMProvider>, existing: { rule: string; accepted: boolean }[] = []) {
  const lines: { level: 'info' | 'warn'; obj: Record<string, unknown>; msg: string }[] = [];
  const log: ScanLog = {
    info: (obj, msg) => lines.push({ level: 'info', obj: obj as Record<string, unknown>, msg }),
    warn: (obj, msg) => lines.push({ level: 'warn', obj: obj as Record<string, unknown>, msg }),
  };
  const conventions = {
    findRepo: async () => ({ id: 'r1', fullName: 'o/r', clonePath: '/clone' }),
    list: async () => existing,
    listConventionSkillBodies: async () => [],
    addCandidates: async (_w: string, _r: string, rows: unknown[]) => rows.length,
  } as unknown as ConventionsRepository;
  const deps: ConventionsDeps = {
    conventions,
    repoIntel: {
      getConventionSamples: async () => ['src/a.ts'],
      getIndexState: async () => ({ lastIndexedSha: 'abc' }),
    },
    checkout: { listRoot: async () => [], read: async () => 'export const a = 1;\n' },
    llm: async () => llm as LLMProvider,
    resolveModel: async () => ({ provider: 'openrouter', model: 'deepseek/x' }),
  };
  return { service: new ConventionsService(deps), log, lines };
}

describe('ConventionsService.scan logging', () => {
  it('logs the start, each LLM event, the finish and the saved counts', async () => {
    let sentMaxTokens: number | undefined;
    const { service, log, lines } = setup({
      completeStructured: async <T,>(req: StructuredRequest<T>) => {
        sentMaxTokens = req.maxTokens;
        req.onEvent?.({ type: 'http_request', attempt: 1, httpTry: 1 });
        req.onEvent?.({ type: 'http_response', attempt: 1, httpTry: 1, status: 502 });
        req.onEvent?.({ type: 'http_request', attempt: 1, httpTry: 2 });
        return {
          data: { conventions: [] } as T,
          model: req.model,
          tokensIn: 100,
          tokensOut: 20,
          costUsd: 0.001,
          raw: '',
          attempts: 1,
        };
      },
    });

    await service.scan('w1', 'r1', log);

    // Capped: a model looping in JSON mode must not write until its own 131k maximum.
    expect(sentMaxTokens).toBe(8_000);

    expect(lines.map((l) => [l.level, l.msg])).toEqual([
      ['info', 'conventions scan: model call started'],
      ['info', 'conventions scan: llm http_request'],
      ['warn', 'conventions scan: llm http_response'],
      ['info', 'conventions scan: llm http_request'],
      ['info', 'conventions scan: model call finished'],
      ['info', 'conventions scan: saved'],
    ]);
    expect(lines[0]!.obj).toMatchObject({ repoId: 'r1', provider: 'openrouter', model: 'deepseek/x', files: 1 });
    expect(lines[3]!.obj).toMatchObject({ httpTry: 2, elapsedMs: expect.any(Number) });
    expect(lines[4]!.obj).toMatchObject({ attempts: 1, tokensIn: 100, tokensOut: 20 });
  });

  it('logs a failed model call before the 502', async () => {
    const { service, log, lines } = setup({
      completeStructured: async () => {
        throw new Error('Request timed out.');
      },
    });

    await expect(service.scan('w1', 'r1', log)).rejects.toThrow('Convention scan failed: Request timed out.');
    expect(lines.at(-1)).toMatchObject({
      level: 'warn',
      msg: 'conventions scan: model call failed',
      obj: { repoId: 'r1', model: 'deepseek/x', reason: 'Request timed out.' },
    });
  });

  it('caps the known rules in the prompt, accepted ones first', async () => {
    const existing = [
      ...Array.from({ length: 250 }, (_, i) => ({ rule: `pending rule ${i}`, accepted: false })),
      { rule: 'accepted rule', accepted: true },
    ];
    let prompt = '';
    const { service } = setup(
      {
        completeStructured: async <T,>(req: StructuredRequest<T>) => {
          prompt = req.messages.map((m) => m.content).join('\n');
          return { data: { conventions: [] } as T, model: req.model, tokensIn: 0, tokensOut: 0, costUsd: null, raw: '', attempts: 1 };
        },
      },
      existing,
    );

    await service.scan('w1', 'r1');

    expect(prompt).toContain('- accepted rule');
    expect(prompt).toContain('- pending rule 198');
    expect(prompt).not.toContain('- pending rule 199');
  });
});
