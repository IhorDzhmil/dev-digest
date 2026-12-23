import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { CreateSkillFromConventions, UpdateConvention } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Conventions module.
 *   GET    /repos/:repoId/conventions           → candidates + scanned_at
 *   POST   /repos/:repoId/conventions/scan      → scan; 409 not indexed, 502 model error
 *   PATCH  /conventions/:id                     → accept / un-accept
 *   DELETE /conventions/:id                     → reject (deletes the row)
 *   POST   /repos/:repoId/conventions/skill     → one skill from accepted candidates
 */

const RepoParams = z.object({ repoId: z.string().uuid() });

export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = app.container.conventionsService;

  app.get('/repos/:repoId/conventions', { schema: { params: RepoParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId, req.params.repoId);
  });

  // One paid model call of up to 2 minutes per request: a tighter limit than the global one.
  app.post(
    '/repos/:repoId/conventions/scan',
    { schema: { params: RepoParams }, config: { rateLimit: { max: 3, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const { repoId } = req.params;
      const started = Date.now();
      // The scan keeps running and saves its result; only this response is lost.
      reply.raw.once('close', () => {
        if (!reply.raw.writableFinished) {
          req.log.warn(
            { repoId, elapsedMs: Date.now() - started },
            'conventions scan: client disconnected before the result was sent',
          );
        }
      });
      return service.scan(workspaceId, repoId, req.log);
    },
  );

  app.patch(
    '/conventions/:id',
    { schema: { params: IdParams, body: UpdateConvention } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.update(workspaceId, req.params.id, req.body.accepted);
    },
  );

  app.delete('/conventions/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    await service.delete(workspaceId, req.params.id);
    return { ok: true };
  });

  app.post(
    '/repos/:repoId/conventions/skill',
    { schema: { params: RepoParams, body: CreateSkillFromConventions } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const skill = await service.createSkill(workspaceId, req.params.repoId, req.body);
      reply.status(201);
      return skill;
    },
  );
}
