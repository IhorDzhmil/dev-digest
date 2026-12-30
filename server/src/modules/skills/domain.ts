import type { SkillType } from '@devdigest/shared';

/** Import rules of the skills module. Pure, no I/O. */

/** Largest skill body, in UTF-8 bytes. */
export const MAX_BODY_BYTES = 64 * 1024;
/** Largest uploaded file, before base64. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const IMPORTED_TYPE: SkillType = 'custom';

export interface ParsedSkill {
  name: string;
  description: string;
  type: SkillType;
  body: string;
}

/** Which archive file is the skill, or why none can be chosen. */
export type SkillFileChoice =
  | { ok: true; path: string; ignored: string[] }
  | { ok: false; reason: string };

const baseName = (path: string) => path.split('/').pop() ?? path;
const depth = (path: string) => path.split('/').length;
/** macOS adds these to archives: `__MACOSX/`, `.DS_Store`, and a `._x` twin of every file. */
const isSystemFile = (path: string) =>
  path.split('/').includes('__MACOSX') ||
  baseName(path) === '.DS_Store' ||
  baseName(path).startsWith('._');

/** SKILL.md closest to the root; otherwise the only .md file. */
export function chooseSkillFile(paths: string[]): SkillFileChoice {
  const files = paths.filter((p) => !isSystemFile(p));
  const choose = (path: string): SkillFileChoice => ({
    ok: true,
    path,
    ignored: files.filter((p) => p !== path),
  });

  const named = files.filter((p) => baseName(p).toLowerCase() === 'skill.md');
  if (named.length > 0) {
    const top = Math.min(...named.map(depth));
    const [first, second] = named.filter((p) => depth(p) === top);
    if (second) return { ok: false, reason: 'The archive contains several skills. Import them one by one.' };
    return choose(first!);
  }
  const [only, another] = files.filter((p) => p.toLowerCase().endsWith('.md'));
  if (!only) return { ok: false, reason: 'The archive has no .md file' };
  if (another) return { ok: false, reason: 'The archive has several .md files and no SKILL.md' };
  return choose(only);
}

/** Split a markdown file into the skill's fields. `filename` is the last fallback for the name. */
export function parseSkillMarkdown(markdown: string, filename: string): ParsedSkill {
  const text = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const match = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text);
  const meta = match ? parseFrontmatter(match[1]!) : {};
  const body = (match ? text.slice(match[0].length) : text).trim();
  return {
    name: meta.name || firstHeading(body) || baseName(filename).replace(/\.[^.]+$/, ''),
    description: meta.description ?? '',
    type: IMPORTED_TYPE,
    body,
  };
}

function firstHeading(body: string): string | undefined {
  return /^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/m.exec(body)?.[1]?.trim();
}

/**
 * Reads top-level `name` and `description` only: plain, quoted, or multi-line
 * (`>`, `|`, or indented continuation lines). Not a YAML parser on purpose — the
 * user sees and can correct the result before saving.
 */
function parseFrontmatter(source: string): { name?: string; description?: string } {
  const result: { name?: string; description?: string } = {};
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const field = /^(name|description):[ \t]*(.*)$/.exec(lines[i]!);
    if (!field) continue;
    const first = field[2]!.trim();
    const continuation: string[] = [];
    while (i + 1 < lines.length && (/^[ \t]+\S/.test(lines[i + 1]!) || lines[i + 1]!.trim() === '')) {
      continuation.push(lines[++i]!.trim());
    }
    const isBlock = /^[>|][+-]?$/.test(first);
    const parts = isBlock ? continuation : [first, ...continuation];
    const value = parts.join(first.startsWith('|') ? '\n' : ' ').trim();
    result[field[1] as 'name' | 'description'] = isBlock ? value : unquote(value);
  }
  return result;
}

function unquote(value: string): string {
  if (value.length < 2) return value;
  if (value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}
