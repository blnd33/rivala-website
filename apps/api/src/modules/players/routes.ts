import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { paginationSchema, playerListQuerySchema, playerSportSchema, profileUpdateSchema } from '@rivala/shared';
import { ok, paged } from '../../lib/http';
import { actorOf, requireAuth, requirePermission } from '../../plugins/auth';
import { writeAudit } from '../../lib/audit';
import { removeImage } from '../media/service';
import * as players from './service';

const handleParams = z.object({ handle: z.string().trim().min(1).max(40) });
const sportParams = z.object({ sportId: z.string().uuid() });

export const publicPlayerRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['players'];
  app.get('/players', { schema: { tags, querystring: playerListQuerySchema } }, async (req) => {
    const { items, total } = await players.listPlayers(req.query);
    return paged(items, total, req.query);
  });
  app.get('/players/:handle', { schema: { tags, params: handleParams } }, async (req) =>
    ok(await players.getPublicPlayer(req.params.handle, req.user?.id ?? null)),
  );
  app.get(
    '/players/:handle/sports/:slug',
    { schema: { tags, params: handleParams.extend({ slug: z.string().max(80) }), querystring: z.object({ season: z.string().max(80).optional() }) } },
    async (req) => ok(await players.getPlayerSport(req.params.handle, req.params.slug, req.query.season)),
  );
  app.post('/players/:handle/follow', { schema: { tags, params: handleParams }, preHandler: requireAuth }, async (req) =>
    ok(await players.follow(req.user!.id, req.params.handle)),
  );
  app.delete('/players/:handle/follow', { schema: { tags, params: handleParams }, preHandler: requireAuth }, async (req) =>
    ok(await players.unfollow(req.user!.id, req.params.handle)),
  );
};

export const mePlayerRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['me'];
  app.get('/me/profile', { schema: { tags }, preHandler: requireAuth }, async (req) => ok(await players.getOwnProfile(req.user!.id)));
  app.patch('/me/profile', { schema: { tags, body: profileUpdateSchema }, preHandler: requireAuth }, async (req) =>
    ok(await players.updateOwnProfile(actorOf(req), req.body)),
  );
  app.get('/me/sports', { schema: { tags }, preHandler: requireAuth }, async (req) => ok(await players.listOwnSports(req.user!.id)));
  app.put('/me/sports/:sportId', { schema: { tags, params: sportParams, body: playerSportSchema }, preHandler: requireAuth }, async (req) =>
    ok(await players.saveOwnSport(req.user!.id, req.params.sportId, req.body.details)),
  );
  app.delete('/me/sports/:sportId', { schema: { tags, params: sportParams }, preHandler: requireAuth }, async (req) =>
    ok(await players.removeOwnSport(req.user!.id, req.params.sportId)),
  );
  app.post('/me/sports/:sportId/primary', { schema: { tags, params: sportParams }, preHandler: requireAuth }, async (req) =>
    ok(await players.setPrimarySport(req.user!.id, req.params.sportId)),
  );
};

export const adminPlayerRoutes: FastifyPluginAsyncZod = async (app) => {
  const guard = requirePermission('players.write');
  const tags = ['admin: players'];
  const idParams = z.object({ id: z.string().uuid() });

  app.get('/players', { schema: { tags, querystring: paginationSchema.extend({ q: z.string().trim().max(80).optional() }) }, onRequest: guard }, async (req) => {
    const { items, total } = await players.adminListPlayers(req.query);
    return paged(items, total, req.query);
  });
  app.get('/players/:id', { schema: { tags, params: idParams }, onRequest: guard }, async (req) => ok(await players.adminGetPlayer(req.params.id)));
  app.patch(
    '/players/:id',
    {
      schema: {
        tags,
        params: idParams,
        body: z.object({
          fullName: z.string().trim().min(2).max(80).optional(),
          headline: z.string().trim().max(80).nullable().optional(),
          bio: z.string().trim().max(500).nullable().optional(),
        }),
      },
      onRequest: guard,
    },
    async (req) => ok(await players.adminUpdatePlayer(actorOf(req), req.params.id, req.body)),
  );
  for (const [route, field] of [
    ['avatar', 'avatarUrl'],
    ['cover', 'coverUrl'],
  ] as const) {
    app.delete(`/players/:id/${route}`, { schema: { tags, params: idParams }, onRequest: guard }, async (req) => {
      const player = await players.adminGetPlayer(req.params.id);
      const userId = player.private.userId;
      if (!userId) return ok({ url: null });
      const actor = actorOf(req);
      return ok(
        await removeImage({
          read: async (tx) => (await tx.userProfile.findUnique({ where: { userId }, select: { [field]: true } }))?.[field] ?? null,
          write: async (tx, url) => {
            await tx.userProfile.update({ where: { userId }, data: { [field]: url } });
          },
          after: (tx, change) =>
            writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: `player.remove_${route}`, entity: 'Player', entityId: req.params.id, before: change.before, after: null }),
        }),
      );
    });
  }
};
