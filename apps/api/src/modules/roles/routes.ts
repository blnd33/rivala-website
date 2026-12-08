import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { roleInputSchema } from '@rivala/shared';
import { prisma } from '../../db';
import { ok } from '../../lib/http';
import { actorOf, requirePermission } from '../../plugins/auth';
import * as roles from './service';

const tags = ['admin: roles'];
const idParams = z.object({ id: z.string().uuid() });

export const adminRoleRoutes: FastifyPluginAsyncZod = async (app) => {
  const guard = requirePermission('roles.manage');

  app.get('/roles', { schema: { tags }, onRequest: guard }, async () => ok(await roles.listRoles(prisma)));

  // Names only, for whoever may assign roles to users; the permission matrix stays behind roles.manage.
  app.get('/role-options', { schema: { tags }, onRequest: requirePermission('users.manage_roles') }, async () =>
    ok(
      await prisma.role.findMany({
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
        select: { key: true, name: true, description: true },
      }),
    ),
  );

  app.get('/permissions', { schema: { tags }, onRequest: guard }, async () =>
    ok(await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { key: 'asc' }], select: { key: true, module: true, description: true } })),
  );

  app.post('/roles', { schema: { tags, body: roleInputSchema }, onRequest: guard }, async (req, reply) => {
    const role = await roles.createRole(prisma, actorOf(req), req.body);
    reply.code(201);
    return ok({ id: role.id, key: role.key });
  });

  app.patch(
    '/roles/:id',
    { schema: { tags, params: idParams, body: roleInputSchema.omit({ key: true }).partial() }, onRequest: guard },
    async (req) => {
      const role = await roles.updateRole(prisma, actorOf(req), req.params.id, req.body);
      return ok({ id: role.id, key: role.key });
    },
  );

  app.delete('/roles/:id', { schema: { tags, params: idParams }, onRequest: guard }, async (req) => {
    await roles.deleteRole(prisma, actorOf(req), req.params.id);
    return ok({ deleted: true });
  });
};
