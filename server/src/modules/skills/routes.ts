import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { SkillType } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { MAX_BODY_BYTES } from './domain.js';

/**
 * Skills module.
 *   GET    /skills                                 → list with agent counts
 *   GET    /skills/:id                             → one skill
 *   POST   /skills                                 → create (also confirms an import)
 *   PUT    /skills/:id                             → update; a changed body adds a version
 *   DELETE /skills/:id                             → delete with links and versions
 *   GET    /skills/:id/agents                      → agents that use the skill
 *   GET    /skills/:id/versions                    → history, newest first
 *   POST   /skills/:id/versions/:version/restore   → old body as a new version
 *   POST   /skills/import/preview                  → parse a file, save nothing
 */

/** A 2 MB file is about 2.8 MB in base64; the app-wide limit is 1 MB. */
const IMPORT_BODY_LIMIT = 3 * 1024 * 1024;

// Postgres text cannot store a NUL character.
const noNul = (text: string) => !text.includes('\0');
const Name = z.string().trim().min(1).max(200).refine(noNul, 'Invalid character');
const Description = z.string().trim().max(2000).refine(noNul, 'Invalid character');
const Body = z
  .string()
  .refine((text) => text.trim().length > 0, 'Body is required')
  .refine((text) => Buffer.byteLength(text) <= MAX_BODY_BYTES, 'Body is larger than 64 KB')
  .refine(noNul, 'Invalid character');

const CreateSkillBody = z.object({
  name: Name,
  description: Description.optional(),
  type: SkillType,
  body: Body,
  source: z.enum(['manual', 'imported_file']).optional(),
  enabled: z.boolean().optional(),
});

const UpdateSkillBody = z.object({
  name: Name.optional(),
  description: Description.optional(),
  type: SkillType.optional(),
  body: Body.optional(),
  enabled: z.boolean().optional(),
  message: z.string().max(200).refine(noNul, 'Invalid character').optional(),
});

const VersionParams = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

const ImportBody = z.object({
  filename: z.string().min(1).max(255),
  content_base64: z.string().base64(),
});

export default async function skillsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = app.container.skillsService;

  app.get('/skills', async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId);
  });

  app.get('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.get(workspaceId, req.params.id);
  });

  app.post('/skills', { schema: { body: CreateSkillBody } }, async (req, reply) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.create(workspaceId, req.body);
    reply.status(201);
    return skill;
  });

  app.put('/skills/:id', { schema: { params: IdParams, body: UpdateSkillBody } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.update(workspaceId, req.params.id, req.body);
  });

  app.delete('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    await service.delete(workspaceId, req.params.id);
    return { ok: true };
  });

  app.get('/skills/:id/agents', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.agents(workspaceId, req.params.id);
  });

  app.get('/skills/:id/versions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.listVersions(workspaceId, req.params.id);
  });

  app.post(
    '/skills/:id/versions/:version/restore',
    { schema: { params: VersionParams } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.restore(workspaceId, req.params.id, req.params.version);
    },
  );

  app.post(
    '/skills/import/preview',
    { bodyLimit: IMPORT_BODY_LIMIT, schema: { body: ImportBody } },
    async (req) => {
      await getContext(app.container, req);
      return service.previewImport(req.body.filename, Buffer.from(req.body.content_base64, 'base64'));
    },
  );
}
