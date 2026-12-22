/**
 * Conventions rules. Pure: no I/O, no clock, no ids.
 *
 * The model proposes rules; this file decides what survives: the evidence must
 * be a snippet that really is in a file the model was shown, the rule must be
 * new, and the line numbers come from the file, not from the model.
 */

/** Largest part of one file sent to the model, in UTF-8 bytes. */
export const MAX_PROMPT_FILE_BYTES = 8 * 1024;
export const TRUNCATED_MARK = '\n… truncated';
/** Longest rule slug, in characters. */
const MAX_SLUG_LENGTH = 48;

/** One candidate exactly as the model returned it (after the schema, before checks). */
export interface RawConvention {
  rule: string;
  category: string;
  evidence_path: string;
  evidence_snippet: string;
  confidence: number;
}

/** A file the model was shown. `content` is the text it saw, already cut for the prompt. */
export interface SentFile {
  path: string;
  content: string;
}

/** A candidate that passed every check, ready to store. */
export interface CheckedConvention {
  rule: string;
  category: string | null;
  evidence_path: string;
  evidence_snippet: string;
  evidence_start_line: number;
  evidence_end_line: number;
  confidence: number;
}

/** The part of a stored candidate that a skill body needs. */
export interface SkillSourceConvention {
  rule: string;
  evidence_path: string;
  evidence_snippet: string;
  evidence_start_line: number | null;
  evidence_end_line: number | null;
}

const ROOT_CONFIG_PATTERNS = [
  /^tsconfig(\.[\w-]+)?\.json$/,
  /^eslint\.config\.(m|c)?js$/,
  /^\.eslintrc(\.[\w-]+)?$/,
  /^\.prettierrc(\.[\w-]+)?$/,
  /^\.editorconfig$/,
];

/** Configs that describe the project (strictness, aliases, banned imports). Matched by name only: root files. */
export function isRootConfigFile(name: string): boolean {
  return ROOT_CONFIG_PATTERNS.some((pattern) => pattern.test(name));
}

/** Cut a file to about MAX_PROMPT_FILE_BYTES and mark the cut. Short text is returned as is. */
export function truncateForPrompt(text: string): string {
  if (Buffer.byteLength(text) <= MAX_PROMPT_FILE_BYTES) return text;
  return Buffer.from(text).subarray(0, MAX_PROMPT_FILE_BYTES).toString('utf8') + TRUNCATED_MARK;
}

/**
 * 1-based inclusive lines where `snippet` occurs in `content`. Whitespace is
 * ignored: both texts are split into tokens, so indentation and line breaks
 * inside the snippet do not matter. Null when the snippet is blank or absent.
 */
export function findSnippetLines(
  content: string,
  snippet: string,
): { start: number; end: number } | null {
  const wanted = snippet.split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return null;

  const tokens: { text: string; line: number }[] = [];
  content.split('\n').forEach((text, index) => {
    for (const token of text.split(/\s+/)) {
      if (token) tokens.push({ text: token, line: index + 1 });
    }
  });

  for (let i = 0; i + wanted.length <= tokens.length; i++) {
    if (wanted.every((token, j) => tokens[i + j]!.text === token)) {
      return { start: tokens[i]!.line, end: tokens[i + wanted.length - 1]!.line };
    }
  }
  return null;
}

/** Comparison key for rules: case, punctuation and spacing do not count. */
export function normaliseRule(rule: string): string {
  return rule
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Keep only candidates whose evidence is real and whose rule is new.
 * `sent` is every file the model saw; `knownRules` are rules already in force
 * (accepted candidates and convention skills). Counts every drop.
 */
export function checkCandidates(
  raw: RawConvention[],
  sent: SentFile[],
  knownRules: string[],
): { kept: CheckedConvention[]; dropped: number } {
  const files = new Map(sent.map((file) => [file.path, file.content]));
  const seen = new Set(knownRules.map(normaliseRule));
  const kept: CheckedConvention[] = [];
  let dropped = 0;

  for (const candidate of raw) {
    const content = files.get(candidate.evidence_path);
    const snippet = candidate.evidence_snippet.trim();
    const lines = content === undefined || !snippet ? null : findSnippetLines(content, snippet);
    const rule = candidate.rule.trim();
    const key = normaliseRule(rule);

    if (!lines || !rule || !key || seen.has(key)) {
      dropped++;
      continue;
    }
    seen.add(key);
    kept.push({
      rule,
      category: candidate.category.trim() || null,
      evidence_path: candidate.evidence_path,
      evidence_snippet: snippet,
      evidence_start_line: lines.start,
      evidence_end_line: lines.end,
      confidence: Math.min(1, Math.max(0, candidate.confidence)),
    });
  }
  return { kept, dropped };
}

/** The rule in lowercase kebab-case, at most 48 characters. */
export function ruleSlug(rule: string): string {
  const slug = rule
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '');
  return slug || 'rule';
}

/**
 * The rules a skill body already states, so the model does not repeat them:
 * each `## ` section gives its heading and its first paragraph. Text before the
 * first heading and fenced code are not rules.
 */
export function skillRulesFromBody(body: string): string[] {
  const rules: string[] = [];
  let inFence = false;
  let inSection = false;
  let paragraph: string[] | null = null;

  const closeParagraph = () => {
    if (paragraph && paragraph.length > 0) rules.push(paragraph.join(' '));
    paragraph = null;
  };

  for (const line of body.split('\n')) {
    if (line.trimStart().startsWith('```')) {
      inFence = !inFence;
      closeParagraph();
      continue;
    }
    if (inFence) continue;

    const heading = /^##[ \t]+(.+?)[ \t]*$/.exec(line);
    if (heading) {
      closeParagraph();
      inSection = true;
      rules.push(heading[1]!.trim());
      paragraph = [];
      continue;
    }
    if (!inSection || paragraph === null) continue;
    if (line.trim() === '') {
      if (paragraph.length > 0) closeParagraph();
      continue;
    }
    paragraph.push(line.trim());
  }
  closeParagraph();
  return rules;
}

/**
 * A backtick fence longer than any backtick run in `text` (at least 3), so repo text cannot
 * close the code block early and turn into markdown of the skill body.
 */
function codeFence(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/**
 * The SKILL.md body of an extracted skill. Rules keep the order of `conventions`.
 * The slug is a `## ` heading; a repeated slug gets `-2`, `-3`, ...
 */
export function buildConventionsSkillBody(
  skill: { name: string; repoFullName: string },
  conventions: SkillSourceConvention[],
): string {
  const used = new Map<string, number>();
  const sections = conventions.map((convention) => {
    const base = ruleSlug(convention.rule);
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    const slug = count === 1 ? base : withSuffix(base, count);
    const fence = codeFence(convention.evidence_snippet);
    const where =
      convention.evidence_start_line === null || convention.evidence_end_line === null
        ? convention.evidence_path
        : `${convention.evidence_path}:${convention.evidence_start_line}-${convention.evidence_end_line}`;
    return [
      `## ${slug}`,
      convention.rule.trim(),
      '',
      `Detected in \`${where}\`:`,
      fence,
      convention.evidence_snippet,
      fence,
      '',
    ].join('\n');
  });

  return [
    `# ${skill.name}`,
    '',
    `House conventions for \`${skill.repoFullName}\`. Flag changes that violate any rule below and cite the offending \`file:line\`.`,
    '',
    ...sections,
  ].join('\n');
}

/** `base-N`, with the base cut so the whole slug still fits MAX_SLUG_LENGTH. */
function withSuffix(base: string, n: number): string {
  const suffix = `-${n}`;
  return base.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-+$/, '') + suffix;
}
