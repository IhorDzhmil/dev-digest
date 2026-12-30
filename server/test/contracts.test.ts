import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  BlastRadius,
  Risks,
  PrHistory,
  SmartDiff,
  Conformance,
  Onboarding,
  EvalRun,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
  PrMeta,
  PromptAssembly,
  SkillListItem,
  RunStats,
  RunSummary,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('skills contracts', () => {
  it('AC-S18: an old trace without skills_tokens stays valid', () => {
    expect(PromptAssembly.safeParse({ system: 's', user: 'u' }).success).toBe(true);
    expect(PromptAssembly.parse({ system: 's', user: 'u', skills: 'x', skills_tokens: 3 }).skills_tokens).toBe(3);
  });

  it('AC-S18: both vendored copies accept the same skill', async () => {
    const client = await import('../../client/src/vendor/shared/contracts/knowledge.js');
    const item = {
      id: '1', name: 'n', description: '', type: 'custom', source: 'imported_file',
      body: 'b', enabled: false, version: 1, vetted_at: null, agents_count: 2,
    };
    expect(client.SkillListItem.parse(item)).toEqual(SkillListItem.parse(item));
  });
});

describe('conventions contracts', () => {
  const candidate = {
    id: 'c1', rule: 'Use named exports', category: 'naming', evidence_path: 'src/a.ts',
    evidence_snippet: 'export const a = 1;', evidence_start_line: 1, evidence_end_line: 1,
    commit_sha: 'abc', confidence: 0.8, accepted: false, created_at: '2026-12-21T00:00:00.000Z',
  };

  it('AC-C14: both vendored copies parse the same conventions payloads', async () => {
    const server = await import('../src/vendor/shared/contracts/knowledge.js');
    const client = await import('../../client/src/vendor/shared/contracts/knowledge.js');
    const old = { ...candidate, category: null, evidence_start_line: null, evidence_end_line: null, commit_sha: null };
    for (const copy of [server, client]) {
      expect(copy.ConventionCandidate.parse(candidate)).toEqual(candidate);
      expect(copy.ConventionCandidate.parse(old)).toEqual(old);
      expect(copy.ConventionCandidate.safeParse({ ...candidate, created_at: undefined }).success).toBe(false);
      expect(copy.ConventionList.parse({ items: [candidate], scanned_at: null })).toEqual({ items: [candidate], scanned_at: null });
      expect(copy.ConventionScanResult.parse({ items: [], sample_files: 12, dropped: 3 })).toEqual({ items: [], sample_files: 12, dropped: 3 });
      expect(copy.ConventionScanResult.safeParse({ items: [], sample_files: 1.5, dropped: 0 }).success).toBe(false);
      expect(copy.UpdateConvention.parse({ accepted: true })).toEqual({ accepted: true });
      expect(copy.UpdateConvention.safeParse({}).success).toBe(false);
      expect(copy.CreateSkillFromConventions.parse({ name: 'x', convention_ids: ['a'] })).toEqual({ name: 'x', convention_ids: ['a'] });
      expect(copy.CreateSkillFromConventions.parse({ name: 'x', description: 'd', convention_ids: ['a'] }).description).toBe('d');
      for (const bad of [{ name: '  ', convention_ids: ['a'] }, { name: 'x', convention_ids: [] }, { name: 'x', convention_ids: ['a', 'a'] }]) {
        expect(copy.CreateSkillFromConventions.safeParse(bad).success).toBe(false);
      }
    }
  });
});

describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ intent: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('Conformance / Onboarding / EvalRun / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      Onboarding.parse({
        sections: [{ kind: 'architecture', title: 'T', body: 'b', links: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      EvalRun.parse({
        recall: 0.82,
        precision: 0.91,
        citation_accuracy: 0.95,
        traces_passed: 17,
        traces_total: 20,
        duration_ms: 12000,
        cost_usd: 0.23,
        per_trace: [{ name: 't01', pass: true, expected: 'x', actual: 'x' }],
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });

  it('AC-S7: RunSummary accepts cost_usd as number or null, rejects a missing field', () => {
    const base = {
      run_id: 'r1',
      agent_id: 'a1',
      agent_name: 'Security',
      provider: 'openai',
      model: 'gpt-4.1',
      status: 'done',
      error: null,
      duration_ms: 1000,
      tokens_in: 100,
      tokens_out: 50,
      findings_count: 0,
      grounding: '0/0 passed',
      ran_at: '2026-06-11T18:44:34.000Z',
      score: 90,
      blockers: 0,
    };
    expect(RunSummary.parse({ ...base, cost_usd: 0.0013 }).cost_usd).toBe(0.0013);
    expect(RunSummary.parse({ ...base, cost_usd: null }).cost_usd).toBeNull();
    expect(() => RunSummary.parse(base)).toThrow();
  });

  it('AC-S7: RunStats parses with and without cost_usd (old traces)', () => {
    const stats = { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0 passed' };
    expect(RunStats.parse({ ...stats, cost_usd: 0.012 }).cost_usd).toBe(0.012);
    expect(() => RunStats.parse({ ...stats, cost_usd: null })).not.toThrow();
    expect(() => RunStats.parse(stats)).not.toThrow();
  });

  it('AC-S7: PrMeta parses with and without cost_usd', () => {
    const pr = {
      number: 482,
      title: 't',
      author: 'a',
      branch: 'b',
      base: 'main',
      head_sha: 'sha',
      additions: 1,
      deletions: 0,
      files_count: 1,
      status: 'needs_review',
    };
    expect(PrMeta.parse({ ...pr, cost_usd: 0.012 }).cost_usd).toBe(0.012);
    expect(() => PrMeta.parse(pr)).not.toThrow();
  });

  it('AC-SRV5: PrMeta parses with and without findings_counts / latest_run_ids, and with null', () => {
    const pr = {
      number: 1,
      title: 't',
      author: 'a',
      branch: 'b',
      base: 'main',
      head_sha: 'sha',
      additions: 1,
      deletions: 0,
      files_count: 1,
      status: 'needs_review',
    };
    expect(() => PrMeta.parse(pr)).not.toThrow();
    const full = PrMeta.parse({
      ...pr,
      findings_counts: { CRITICAL: 1, WARNING: 2, SUGGESTION: 3 },
      latest_run_ids: ['r1', 'r2'],
    });
    expect(full.findings_counts).toEqual({ CRITICAL: 1, WARNING: 2, SUGGESTION: 3 });
    expect(full.latest_run_ids).toEqual(['r1', 'r2']);
    const nulls = PrMeta.parse({ ...pr, findings_counts: null, latest_run_ids: null });
    expect(nulls.findings_counts).toBeNull();
    expect(nulls.latest_run_ids).toBeNull();
    expect(() => PrMeta.parse({ ...pr, findings_counts: { CRITICAL: 1 } })).toThrow();
  });
});
