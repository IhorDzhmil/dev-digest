import { describe, it, expect } from 'vitest';
import {
  MAX_PROMPT_FILE_BYTES,
  TRUNCATED_MARK,
  isRootConfigFile,
  truncateForPrompt,
  normaliseRule,
  findSnippetLines,
  checkCandidates,
  ruleSlug,
  skillRulesFromBody,
  buildConventionsSkillBody,
  type RawConvention,
} from '../src/modules/conventions/domain.js';

const A = ['import { x } from "./x";', '', 'export function load(id: string) {', '  if (!id) throw new NotFoundError();', '  return x(id);', '}'].join('\n');
const B = 'export const one = 1;\nexport const two = 2;\n';

/** The files that were sent to the model. */
const sent = [
  { path: 'src/a.ts', content: A },
  { path: 'src/b.ts', content: B },
];

const raw = (patch: Partial<RawConvention> = {}): RawConvention => ({
  rule: 'Throw NotFoundError for a missing record',
  category: 'errors',
  evidence_path: 'src/a.ts',
  evidence_snippet: 'if (!id) throw new NotFoundError();',
  confidence: 0.8,
  ...patch,
});

describe('conventions domain: inputs', () => {
  it('AC-C7: root configs are recognised, other files and nested configs are not', () => {
    for (const name of ['tsconfig.json', 'tsconfig.build.json', 'eslint.config.mjs', 'eslint.config.js', '.eslintrc', '.eslintrc.json', '.prettierrc', '.prettierrc.json', '.editorconfig']) {
      expect(isRootConfigFile(name), name).toBe(true);
    }
    for (const name of ['package.json', 'src/tsconfig.json', 'apps/web/.eslintrc.json', 'README.md', 'src/a.ts']) {
      expect(isRootConfigFile(name), name).toBe(false);
    }
  });

  it('AC-C7: a long file is cut to about 8 KB with a visible mark; a short one is unchanged', () => {
    expect(MAX_PROMPT_FILE_BYTES).toBe(8 * 1024);
    expect(truncateForPrompt(B)).toBe(B);
    const cut = truncateForPrompt('x'.repeat(20_000));
    expect(cut.endsWith(TRUNCATED_MARK)).toBe(true);
    expect(TRUNCATED_MARK).toContain('… truncated');
    expect(Buffer.byteLength(cut)).toBeLessThanOrEqual(MAX_PROMPT_FILE_BYTES + Buffer.byteLength(TRUNCATED_MARK) + 1);
  });
});

describe('conventions domain: evidence check', () => {
  it('AC-C5: line numbers point at the snippet, also when whitespace differs', () => {
    expect(findSnippetLines(A, 'if (!id) throw new NotFoundError();')).toEqual({ start: 4, end: 4 });
    expect(findSnippetLines(A, 'export function load(id: string) {\n    if (!id)   throw new NotFoundError();')).toEqual({ start: 3, end: 4 });
    expect(findSnippetLines(B, 'export const two = 2;')).toEqual({ start: 2, end: 2 });
    expect(findSnippetLines(A, 'return y(id);')).toBeNull();
    expect(findSnippetLines(A, '   ')).toBeNull();
  });

  it('AC-C5: a kept candidate gets lines, a trimmed rule, its category and a clamped confidence', () => {
    const { kept, dropped } = checkCandidates(
      [raw({ rule: '  Throw NotFoundError for a missing record ', confidence: 1.7 }), raw({ rule: 'Export constants', evidence_path: 'src/b.ts', evidence_snippet: 'export const one = 1;', category: '  ', confidence: -0.3 })],
      sent,
      [],
    );
    expect(dropped).toBe(0);
    expect(kept).toEqual([
      {
        rule: 'Throw NotFoundError for a missing record',
        category: 'errors',
        evidence_path: 'src/a.ts',
        evidence_snippet: 'if (!id) throw new NotFoundError();',
        evidence_start_line: 4,
        evidence_end_line: 4,
        confidence: 1,
      },
      {
        rule: 'Export constants',
        category: null,
        evidence_path: 'src/b.ts',
        evidence_snippet: 'export const one = 1;',
        evidence_start_line: 1,
        evidence_end_line: 1,
        confidence: 0,
      },
    ]);
  });

  it('AC-C6: drops a path that was not sent (also a real repo file), a blank or missing snippet and a blank rule', () => {
    const { kept, dropped } = checkCandidates(
      [
        raw({ evidence_path: 'src/secret.ts' }), // exists in the repo, but the model never saw it
        raw({ evidence_path: '../etc/passwd' }),
        raw({ evidence_snippet: '   ' }),
        raw({ evidence_snippet: 'throw new Error("nope")' }),
        raw({ rule: '  ' }),
        raw(),
      ],
      sent,
      [],
    );
    expect(dropped).toBe(5);
    expect(kept.map((c) => c.rule)).toEqual(['Throw NotFoundError for a missing record']);
  });
});

describe('conventions domain: de-duplication', () => {
  it('AC-C12: rules are compared after normalisation', () => {
    expect(normaliseRule('  Use   NAMED exports\n')).toBe(normaliseRule('use named exports'));
    expect(normaliseRule('Use named exports')).not.toBe(normaliseRule('Use default exports'));
  });

  it('AC-C12: drops a rule equal to a known rule or to another candidate of the same scan', () => {
    const { kept, dropped } = checkCandidates(
      [
        raw({ rule: 'Use named exports', evidence_path: 'src/b.ts', evidence_snippet: 'export const one = 1;' }),
        raw({ rule: 'use  NAMED exports', evidence_path: 'src/b.ts', evidence_snippet: 'export const two = 2;' }),
        raw({ rule: 'Throw NOTFOUNDERROR for a missing record' }),
      ],
      sent,
      ['Throw NotFoundError for a missing record'],
    );
    expect(kept.map((c) => c.rule)).toEqual(['Use named exports']);
    expect(dropped).toBe(2);
  });

  it('AC-C12: the known rules of a convention skill are its ## sections', () => {
    const manual = '# House rules\n\nIntro text.\n\n## Prefer named exports\nDefault exports are hard to grep.\n\n## errors\nThrow AppError subclasses.\n';
    const rules = skillRulesFromBody(manual);
    expect(rules).toContain('Prefer named exports');
    expect(rules).toContain('Throw AppError subclasses.');
    expect(rules).not.toContain('Intro text.');

    const built = buildConventionsSkillBody({ name: 'x', repoFullName: 'acme/api' }, [
      { rule: 'Use named exports', evidence_path: 'src/b.ts', evidence_snippet: 'export const one = 1;', evidence_start_line: 1, evidence_end_line: 1 },
    ]);
    expect(skillRulesFromBody(built)).toContain('Use named exports');
  });
});

describe('conventions domain: skill body', () => {
  it('AC-C12: slug is lowercase kebab-case, at most 48 characters', () => {
    expect(ruleSlug('Use `AppError` subclasses, not raw Error!')).toBe('use-apperror-subclasses-not-raw-error');
    const long = ruleSlug('Every repository query must be scoped by the workspace id of the caller always');
    expect(long.length).toBeLessThanOrEqual(48);
    expect(long).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('AC-C12: buildConventionsSkillBody keeps the given order and numbers repeated slugs', () => {
    const body = buildConventionsSkillBody({ name: 'api-conventions', repoFullName: 'acme/api' }, [
      { rule: 'Use named exports', evidence_path: 'src/b.ts', evidence_snippet: 'export const one = 1;', evidence_start_line: 1, evidence_end_line: 1 },
      { rule: 'Throw NotFoundError for a missing record', evidence_path: 'src/a.ts', evidence_snippet: 'if (!id) throw new NotFoundError();', evidence_start_line: 4, evidence_end_line: 4 },
      { rule: 'Use named exports.', evidence_path: 'src/b.ts', evidence_snippet: 'export const two = 2;', evidence_start_line: 2, evidence_end_line: 2 },
    ]);
    expect(body).toBe(
      [
        '# api-conventions',
        '',
        'House conventions for `acme/api`. Flag changes that violate any rule below and cite the offending `file:line`.',
        '',
        '## use-named-exports',
        'Use named exports',
        '',
        'Detected in `src/b.ts:1-1`:',
        '```',
        'export const one = 1;',
        '```',
        '',
        '## throw-notfounderror-for-a-missing-record',
        'Throw NotFoundError for a missing record',
        '',
        'Detected in `src/a.ts:4-4`:',
        '```',
        'if (!id) throw new NotFoundError();',
        '```',
        '',
        '## use-named-exports-2',
        'Use named exports.',
        '',
        'Detected in `src/b.ts:2-2`:',
        '```',
        'export const two = 2;',
        '```',
        '',
      ].join('\n'),
    );
  });

  it('AC-C12: a snippet with its own backtick fence gets a longer fence', () => {
    const snippet = 'const md = `\n```ts\nx\n```\n`;';
    const body = buildConventionsSkillBody({ name: 'n', repoFullName: 'acme/api' }, [
      { rule: 'Keep markdown in templates', evidence_path: 'src/a.ts', evidence_snippet: snippet, evidence_start_line: 1, evidence_end_line: 4 },
    ]);
    expect(body).toContain(['Detected in `src/a.ts:1-4`:', '````', snippet, '````', ''].join('\n'));
  });
});
