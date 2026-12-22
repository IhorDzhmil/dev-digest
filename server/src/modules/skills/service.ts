import type {
  ArchiveReader,
  Skill,
  SkillAgent,
  SkillImportPreview,
  SkillListItem,
  SkillType,
  SkillVersion,
} from '@devdigest/shared';
import { NotFoundError, ValidationError } from '../../platform/errors.js';
import { MAX_BODY_BYTES, MAX_IMPORT_BYTES, chooseSkillFile, parseSkillMarkdown } from './domain.js';
import type { SkillsRepository, UpdateSkill } from './ports.js';

export interface SkillsDeps {
  skills: SkillsRepository;
  archive: ArchiveReader;
  now: () => Date;
}

export interface CreateSkillInput {
  name: string;
  description?: string;
  type: SkillType;
  body: string;
  source?: 'manual' | 'imported_file' | 'extracted';
  enabled?: boolean;
}

/** Skills: reusable review rules. Text only — nothing here is ever executed. */
export class SkillsService {
  constructor(private deps: SkillsDeps) {}

  async list(workspaceId: string): Promise<SkillListItem[]> {
    return this.deps.skills.list(workspaceId);
  }

  async get(workspaceId: string, id: string): Promise<Skill> {
    return found(await this.deps.skills.getById(workspaceId, id));
  }

  /** An imported skill always starts disabled: the user enables it after reading it. */
  async create(workspaceId: string, input: CreateSkillInput): Promise<Skill> {
    const source = input.source ?? 'manual';
    return this.deps.skills.insert({
      workspaceId,
      name: input.name,
      description: input.description ?? '',
      type: input.type,
      source,
      body: input.body,
      enabled: (source === 'manual' || source === 'extracted') && (input.enabled ?? true),
    });
  }

  async update(workspaceId: string, id: string, patch: UpdateSkill): Promise<Skill> {
    return found(
      await this.deps.skills.update(
        workspaceId,
        id,
        { ...patch, message: patch.message?.trim() || null },
        this.deps.now(),
      ),
    );
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    if (!(await this.deps.skills.deleteById(workspaceId, id))) {
      throw new NotFoundError('Skill not found');
    }
  }

  async agents(workspaceId: string, id: string): Promise<SkillAgent[]> {
    await this.get(workspaceId, id);
    return this.deps.skills.agents(workspaceId, id);
  }

  async listVersions(workspaceId: string, id: string): Promise<SkillVersion[]> {
    await this.get(workspaceId, id);
    return this.deps.skills.listVersions(workspaceId, id);
  }

  /** The old body becomes a new version; history is never rewritten. */
  async restore(workspaceId: string, id: string, version: number): Promise<Skill> {
    const old = await this.deps.skills.getVersion(workspaceId, id, version);
    if (!old) throw new NotFoundError('Skill version not found');
    return this.update(workspaceId, id, {
      body: old.body,
      message: `Restored from v${version}`,
    });
  }

  /** Reads an uploaded `.md` or `.zip` and shows what it would create. Saves nothing. */
  previewImport(filename: string, data: Uint8Array): SkillImportPreview {
    if (data.length > MAX_IMPORT_BYTES) throw new ValidationError('The file is larger than 2 MB');
    const name = filename.toLowerCase();
    if (name.endsWith('.md')) return toPreview(data, filename, []);
    if (!name.endsWith('.zip')) throw new ValidationError('Only .md and .zip files are supported');

    const choice = chooseSkillFile(this.deps.archive.list(data));
    if (!choice.ok) throw new ValidationError(choice.reason);
    const file = this.deps.archive.read(data, choice.path, MAX_BODY_BYTES);
    return toPreview(file, choice.path, choice.ignored);
  }
}

function toPreview(data: Uint8Array, filename: string, ignored: string[]): SkillImportPreview {
  if (data.length > MAX_BODY_BYTES) throw new ValidationError('The skill text is larger than 64 KB');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    throw new ValidationError('The skill file is not valid UTF-8 text');
  }
  const parsed = parseSkillMarkdown(text, filename);
  if (!parsed.body) throw new ValidationError('The skill file has no text');
  return { ...parsed, ignored_files: ignored };
}

function found(skill: Skill | undefined): Skill {
  if (!skill) throw new NotFoundError('Skill not found');
  return skill;
}
