import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { paginationSchema } from '@rivala/shared';
import { prisma, type Prisma } from '../../db';
import { paged, skipTake } from '../../lib/http';
import { requirePermission } from '../../plugins/auth';

const query = paginationSchema.extend({
  actorId: z.string().uuid().optional(),
  entity: z.string().max(60).optional(),
  entityId: z.string().max(60).optional(),
  action: z.string().max(60).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const adminAuditRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/audit-logs', { schema: { tags: ['admin: audit'], querystring: query }, onRequest: requirePermission('audit.read') }, async (req) => {
    const q = req.query;
    const where: Prisma.AuditLogWhereInput = {
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.action ? { action: { startsWith: q.action } } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { id: true, username: true } } },
        ...skipTake(q),
      }),
      prisma.auditLog.count({ where }),
    ]);
    return paged(
      rows.map((r) => ({
        id: r.id,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        before: r.before,
        after: r.after,
        ip: r.ip,
        createdAt: r.createdAt.toISOString(),
        actor: r.actor ? { id: r.actor.id, username: r.actor.username } : null,
      })),
      total,
      q,
    );
  });
};
