import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { bulkIdsSchema, paginationSchema, userRolesSchema } from '@rivala/shared';
import { ok, paged } from '../../lib/http';
import { requirePermission } from '../../plugins/auth';
import * as users from './service';

const listQuery = paginationSchema.extend({
  q: z.string().max(100).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  role: z.string().max(60).optional(),
});
const idParams = z.object({ id: z.string().uuid() });
const tags = ['admin: users'];

function actor(req: { user: { id: string; roles: string[] } | null; ip: string }) {
  return { id: req.user!.id, roles: req.user!.roles, ip: req.ip };
}

export const adminUserRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/users', { schema: { tags, querystring: listQuery }, onRequest: requirePermission('users.read') }, async (req) => {
    const { items, total } = await users.listUsers(req.query);
    return paged(items, total, req.query);
  });

  app.get(
    '/users/export.csv',
    { schema: { tags, querystring: listQuery.omit({ page: true, pageSize: true }) }, onRequest: requirePermission('users.export') },
    async (req, reply) => {
      reply.header('content-type', 'text/csv; charset=utf-8');
      reply.header('content-disposition', `attachment; filename="rivala-users-${new Date().toISOString().slice(0, 10)}.csv"`);
      return users.exportUsersCsv(req.query);
    },
  );

  app.get('/users/:id', { schema: { tags, params: idParams }, onRequest: requirePermission('users.read') }, async (req) =>
    ok(await users.getUser(req.params.id)),
  );

  app.patch(
    '/users/:id/roles',
    { schema: { tags, params: idParams, body: userRolesSchema }, onRequest: requirePermission('users.manage_roles') },
    async (req) => ok(await users.setUserRoles(actor(req), req.params.id, req.body.roles)),
  );

  app.post(
    '/users/:id/suspend',
    {
      schema: { tags, params: idParams, body: z.object({ reason: z.string().trim().max(300).optional() }).default({}) },
      onRequest: requirePermission('users.suspend'),
    },
    async (req) => ok(await users.suspendUsers(actor(req), [req.params.id], req.body?.reason)),
  );

  app.post('/users/:id/restore', { schema: { tags, params: idParams }, onRequest: requirePermission('users.suspend') }, async (req) =>
    ok(await users.restoreUser(actor(req), req.params.id)),
  );

  app.post(
    '/users/bulk-suspend',
    {
      schema: { tags, body: bulkIdsSchema.extend({ reason: z.string().trim().max(300).optional() }) },
      onRequest: requirePermission('users.suspend'),
    },
    async (req) => ok(await users.suspendUsers(actor(req), req.body.ids, req.body.reason)),
  );
};
