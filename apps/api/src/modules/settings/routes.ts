import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { settingUpdateSchema } from '@rivala/shared';
import { prisma } from '../../db';
import { ok } from '../../lib/http';
import { badRequest } from '../../lib/errors';
import { actorOf, requirePermission } from '../../plugins/auth';
import * as settings from './service';
import { clearHomeCacheOnWrite } from '../home/service';

export const publicSettingsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/settings/public', { schema: { tags: ['settings'] } }, async () => ok(await settings.getPublicSettings()));
};

export const adminSettingsRoutes: FastifyPluginAsyncZod = async (app) => {
  const guard = requirePermission('settings.write');
  app.addHook('onSend', clearHomeCacheOnWrite);
  const tags = ['admin: settings'];

  app.get('/settings', { schema: { tags }, onRequest: guard }, async () => ok(await settings.getAllSettings()));

  app.put(
    '/settings/:key',
    { schema: { tags, params: z.object({ key: z.string().max(40) }), body: settingUpdateSchema }, onRequest: guard },
    async (req) => {
      try {
        return ok(await settings.updateSetting(actorOf(req), req.params.key, req.body.value));
      } catch (err) {
        if (err instanceof z.ZodError) {
          const details = Object.fromEntries(err.issues.map((i) => [i.path.join('.') || 'value', i.message]));
          throw badRequest('VALIDATION_ERROR', 'Some fields need attention.', details);
        }
        throw err;
      }
    },
  );

  // Choices for the homepage setting's featured player, venues and tournaments.
  app.get('/homepage-options', { schema: { tags }, onRequest: guard }, async () => {
    const [players, venues, tournaments] = await Promise.all([
      prisma.player.findMany({
        where: { user: { deletedAt: null, status: 'ACTIVE' } },
        select: { id: true, rivalaId: true, user: { select: { username: true, profile: { select: { fullName: true } } } } },
        orderBy: { rivalaId: 'asc' },
        take: 500,
      }),
      prisma.venue.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      prisma.tournament.findMany({
        where: { deletedAt: null, status: { in: ['UPCOMING', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS'] } },
        select: { id: true, name: true },
        orderBy: { startsAt: 'asc' },
      }),
    ]);
    return ok({
      players: players.map((p) => ({ id: p.id, label: p.user?.profile?.fullName ?? p.user?.username ?? p.rivalaId, rivalaId: p.rivalaId })),
      venues: venues.map((v) => ({ id: v.id, label: v.name })),
      tournaments: tournaments.map((t) => ({ id: t.id, label: t.name })),
    });
  });

  app.get('/feature-flags', { schema: { tags }, onRequest: guard }, async () => ok(await settings.listFlags()));

  app.patch(
    '/feature-flags/:key',
    { schema: { tags, params: z.object({ key: z.string().max(60) }), body: z.object({ enabled: z.boolean() }) }, onRequest: guard },
    async (req) => ok(await settings.setFlag(actorOf(req), req.params.key, req.body.enabled)),
  );
};
