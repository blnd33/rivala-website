import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sportInputSchema } from '@rivala/shared';
import { ok } from '../../lib/http';
import { actorOf, requirePermission } from '../../plugins/auth';
import * as sports from './service';
import { clearHomeCacheOnWrite } from '../home/service';

const idParams = z.object({ id: z.string().uuid() });

export const publicSportRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/sports', { schema: { tags: ['sports'] } }, async () => ok(await sports.listPublicSports()));
  app.get('/sports/:slug', { schema: { tags: ['sports'], params: z.object({ slug: z.string().max(80) }) } }, async (req) =>
    ok(await sports.getPublicSport(req.params.slug)),
  );
};

export const adminSportRoutes: FastifyPluginAsyncZod = async (app) => {
  const guard = requirePermission('sports.write');
  app.addHook('onSend', clearHomeCacheOnWrite);
  const tags = ['admin: sports'];

  app.get('/sports', { schema: { tags }, onRequest: guard }, async () => ok(await sports.listAdminSports()));
  app.get('/sports/:id', { schema: { tags, params: idParams }, onRequest: guard }, async (req) => ok(await sports.getAdminSport(req.params.id)));

  app.post('/sports', { schema: { tags, body: sportInputSchema }, onRequest: guard }, async (req, reply) => {
    reply.code(201);
    return ok(await sports.createSport(actorOf(req), req.body));
  });

  app.put('/sports/:id', { schema: { tags, params: idParams, body: sportInputSchema }, onRequest: guard }, async (req) =>
    ok(await sports.updateSport(actorOf(req), req.params.id, req.body)),
  );

  app.patch(
    '/sports/:id/status',
    { schema: { tags, params: idParams, body: z.object({ enabled: z.boolean() }) }, onRequest: guard },
    async (req) => ok(await sports.setSportEnabled(actorOf(req), req.params.id, req.body.enabled)),
  );

  app.delete('/sports/:id', { schema: { tags, params: idParams }, onRequest: guard }, async (req) =>
    ok(await sports.removeSport(actorOf(req), req.params.id)),
  );
};
