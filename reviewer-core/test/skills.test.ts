import { describe, it, expect } from 'vitest';
import { MockGitClient, MockLLMProvider } from '../../server/src/adapters/mocks.js';
import { assemblePrompt, formatSkill, reviewPullRequest } from '../src/index.js';

const base = { system: 'sys', diff: 'DIFF', prDescription: 'PR text' };
const userOf = (parts: Parameters<typeof assemblePrompt>[0]) => assemblePrompt(parts).messages[1]!.content;

describe('skills in the prompt', () => {
  it('AC-S1: formats name, description and body; a blank description is left out', () => {
    expect(formatSkill({ name: 'a', description: 'When to use', body: '\nRule\n\n- x\n' })).toBe(
      '### a\nWhen to use\n\nRule\n\n- x',
    );
    expect(formatSkill({ name: 'a', description: '  ', body: 'Rule' })).toBe('### a\n\nRule');
  });

  it('AC-S2: keeps the order of the input', () => {
    expect(userOf({ ...base, skills: ['### b', '### a'] })).toContain('## Skills / rules\n### b\n\n### a');
  });

  it('AC-S3: no skills leaves the prompt unchanged', () => {
    const without = assemblePrompt(base);
    for (const skills of [undefined, []]) {
      const result = assemblePrompt({ ...base, skills });
      expect(result.messages).toEqual(without.messages);
      expect(result.assembly.skills).toBeNull();
    }
  });

  it('AC-S4: skills are trusted, the diff and the PR description are not', () => {
    const user = userOf({ ...base, skills: ['### rule'] });
    const fenced = [...user.matchAll(/<untrusted[^>]*>[\s\S]*?<\/untrusted>/g)].map((m) => m[0]).join();
    expect(fenced).not.toContain('### rule');
    expect(fenced).toContain('DIFF');
    expect(fenced).toContain('PR text');
  });

  it('AC-S5: map-reduce sends the same skills with every call', async () => {
    const llm = new MockLLMProvider('openai', {
      structured: { verdict: 'approve', summary: 's', score: 100, findings: [] },
    });
    const one = await new MockGitClient().diff();
    const files = [one.files[0]!, { ...one.files[0]!, path: 'src/other.ts' }];
    await reviewPullRequest({
      systemPrompt: 'sys', model: 'm', llm, strategy: 'map-reduce', diff: { ...one, files }, skills: ['### rule'],
    });
    expect(llm.calls).toHaveLength(2);
    for (const call of llm.calls) {
      const { messages } = call.req as { messages: { content: string }[] };
      expect(messages[1]!.content).toContain('## Skills / rules\n### rule');
    }
  });
});
