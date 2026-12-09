import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { paginationSchema } from '@rivala/shared';
import { ok } from '../../lib/http';
import { requireAuth } from '../../plugins/auth';
import * as notifications from './service';

const tags = ['notifications'];

/** The signed-in user's own notifications. */
export const notificationRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/notifications', { schema: { tags, querystring: paginationSchema }, preHandler: requireAuth }, async (req) => {
    const { items, total, unread } = await notifications.listNotifications(req.user!.id, req.query);
    return { data: items, meta: { page: req.query.page, pageSize: req.query.pageSize, total, unread } };
  });

  app.get('/notifications/unread-count', { schema: { tags }, preHandler: requireAuth }, async (req) =>
    ok({ unread: await notifications.unreadCount(req.user!.id) }),
  );

  app.post(
    '/notifications/:id/read',
    { schema: { tags, params: z.object({ id: z.string().uuid() }) }, preHandler: requireAuth },
    async (req) => ok(await notifications.markRead(req.user!.id, req.params.id)),
  );

  app.post('/notifications/read-all', { schema: { tags }, preHandler: requireAuth }, async (req) =>
    ok(await notifications.markAllRead(req.user!.id)),
  );
};
