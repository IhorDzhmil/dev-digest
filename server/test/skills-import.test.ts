import { describe, it, expect } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { ZipArchiveReader } from '../src/adapters/archive/zip.js';
import { MAX_IMPORT_BYTES, chooseSkillFile, parseSkillMarkdown } from '../src/modules/skills/domain.js';
import type { SkillsRepository } from '../src/modules/skills/ports.js';
import { SkillsService } from '../src/modules/skills/service.js';

/** No repository methods: a preview that tried to save would throw. */
const service = new SkillsService({
  skills: {} as SkillsRepository,
  archive: new ZipArchiveReader(),
  now: () => new Date(),
});
const rejected = (work: () => unknown) => {
  try {
    work();
  } catch (err) {
    return (err as { statusCode?: number }).statusCode;
  }
  return 'accepted';
};

describe('parseSkillMarkdown', () => {
  it('AC-S11: reads name and description from the frontmatter and removes it from the body', () => {
    const md = '---\nname: flaky-tests\ndescription: "Flag \\"random\\" tests"\nlicense: MIT\n---\n\n# Title\nText\n';
    expect(parseSkillMarkdown(md, 'x.md')).toEqual({
      name: 'flaky-tests',
      description: 'Flag "random" tests',
      type: 'custom',
      body: '# Title\nText',
    });
  });

  it('AC-S11: reads multi-line descriptions and Windows line ends', () => {
    const folded = '---\r\ndescription: >-\r\n  One\r\n  two\r\nname: a\r\nmetadata:\r\n  name: nested\r\n---\r\nBody';
    expect(parseSkillMarkdown(folded, 'x.md')).toMatchObject({ name: 'a', description: 'One two', body: 'Body' });
    expect(parseSkillMarkdown('---\ndescription: One\n  two\n---\nB', 'x.md').description).toBe('One two');
  });

  it('AC-S11: falls back to the first heading, then to the file name', () => {
    expect(parseSkillMarkdown('Intro\n\n## Edge cases ##\n', 'x.md').name).toBe('Edge cases');
    expect(parseSkillMarkdown('Only text', 'dir/over-mocking.md').name).toBe('over-mocking');
  });
});

describe('chooseSkillFile', () => {
  it('AC-S12: prefers SKILL.md closest to the root and lists the rest', () => {
    expect(chooseSkillFile(['a/b/SKILL.md', 'a/SKILL.md', 'a/run.sh', '__MACOSX/a/._SKILL.md'])).toEqual({
      ok: true,
      path: 'a/SKILL.md',
      ignored: ['a/b/SKILL.md', 'a/run.sh'],
    });
  });

  it('AC-S12: accepts the only .md file and rejects unclear archives', () => {
    expect(chooseSkillFile(['rule.md', '._rule.md', 'x.js'])).toMatchObject({ ok: true, path: 'rule.md' });
    for (const paths of [['x.js'], ['a.md', 'b.md'], ['a/SKILL.md', 'b/SKILL.md']]) {
      expect(chooseSkillFile(paths).ok).toBe(false);
    }
  });
});

describe('previewImport', () => {
  const skill = strToU8('---\nname: s\n---\nRule');

  it('AC-S10/AC-S12: previews .md and .zip, scripts are only listed', () => {
    expect(service.previewImport('s.md', skill)).toMatchObject({ name: 's', body: 'Rule', ignored_files: [] });
    const zip = zipSync({ 'pkg/SKILL.md': skill, 'pkg/install.sh': strToU8('exit 1') });
    expect(service.previewImport('s.zip', zip)).toEqual({
      name: 's',
      description: '',
      type: 'custom',
      body: 'Rule',
      ignored_files: ['pkg/install.sh'],
    });
  });

  it('AC-S10: rejects other types, oversized, empty and non-text files', () => {
    expect(rejected(() => service.previewImport('s.tar.gz', skill))).toBe(422);
    expect(rejected(() => service.previewImport('s.zip', new Uint8Array(MAX_IMPORT_BYTES + 1)))).toBe(422);
    expect(rejected(() => service.previewImport('s.md', strToU8('  \n')))).toBe(422);
    expect(rejected(() => service.previewImport('s.md', new Uint8Array([0xff, 0xfe, 0x00])))).toBe(422);
  });

  it('AC-S13: rejects a damaged archive', () => {
    const zip = zipSync({ 'SKILL.md': skill });
    expect(rejected(() => service.previewImport('s.zip', strToU8('not a zip')))).toBe(422);
    expect(rejected(() => service.previewImport('s.zip', zip.subarray(0, zip.length - 30)))).toBe(422);
  });

  it('AC-S13: stops at 64 KB even when the declared size is false', () => {
    const zip = zipSync({ 'SKILL.md': new Uint8Array(1_500_000).fill(97) });
    expect(rejected(() => service.previewImport('s.zip', zip))).toBe(422);
    // Size fields: local header at +22, central directory header at +24.
    const view = new DataView(zip.buffer, zip.byteOffset, zip.length);
    for (let i = 0; i < zip.length - 4; i++) {
      const signature = view.getUint32(i, true);
      if (signature === 0x04034b50) view.setUint32(i + 22, 10, true);
      if (signature === 0x02014b50) view.setUint32(i + 24, 10, true);
    }
    expect(rejected(() => service.previewImport('s.zip', zip))).toBe(422);
  });
});
