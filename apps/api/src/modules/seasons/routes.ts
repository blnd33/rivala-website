import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { seasonInputSchema, seasonUpdateSchema } from '@rivala/shared';
import { ok } from '../../lib/http';
import { actorOf, requirePermission } from '../../plugins/auth';
import * as seasons from './service';

const idParams = z.object({ id: z.string().uuid() });

export const publicSeasonRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/seasons', { schema: { tags: ['seasons'] } }, async () => ok(await seasons.listPublicSeasons()));
};

export const adminSeasonRoutes: FastifyPluginAsyncZod = async (app) => {
  const guard = requirePermission('seasons.write');
  const tags = ['admin: seasons'];

  app.get('/seasons', { schema: { tags }, onRequest: guard }, async () => ok(await seasons.listAdminSeasons()));
  app.post('/seasons', { schema: { tags, body: seasonInputSchema }, onRequest: guard }, async (req, reply) => {
    reply.code(201);
    return ok(await seasons.createSeason(actorOf(req), req.body));
  });
  app.patch('/seasons/:id', { schema: { tags, params: idParams, body: seasonUpdateSchema }, onRequest: guard }, async (req) =>
    ok(await seasons.updateSeason(actorOf(req), req.params.id, req.body)),
  );
  app.delete('/seasons/:id', { schema: { tags, params: idParams }, onRequest: guard }, async (req) =>
    ok(await seasons.deleteSeason(actorOf(req), req.params.id)),
  );
  app.post('/seasons/:id/activate', { schema: { tags, params: idParams }, onRequest: guard }, async (req) =>
    ok(await seasons.activateSeason(actorOf(req), req.params.id)),
  );
  app.post('/seasons/:id/close', { schema: { tags, params: idParams }, onRequest: guard }, async (req) =>
    ok(await seasons.closeSeason(actorOf(req), req.params.id)),
  );
  app.post('/seasons/:id/archive', { schema: { tags, params: idParams }, onRequest: guard }, async (req) =>
    ok(await seasons.archiveSeason(actorOf(req), req.params.id)),
  );
};
