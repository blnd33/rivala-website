import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { paginationSchema, rankingAdjustmentSchema, rankingQuerySchema, rankingRecomputeSchema } from '@rivala/shared';
import { ok, paged } from '../../lib/http';
import { actorOf, requirePermission } from '../../plugins/auth';
import * as rankings from './service';

export const publicRankingRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/rankings', { schema: { tags: ['rankings'], querystring: rankingQuerySchema } }, async (req) => {
    const { table, total } = await rankings.getRankingTable(req.query);
    return ok(table, { page: req.query.page, pageSize: req.query.pageSize, total });
  });
};

export const adminRankingRoutes: FastifyPluginAsyncZod = async (app) => {
  const guard = requirePermission('rankings.write');
  const tags = ['admin: rankings'];

  app.post('/rankings/adjustments', { schema: { tags, body: rankingAdjustmentSchema }, onRequest: guard }, async (req, reply) => {
    reply.code(201);
    return ok(await rankings.adjust(actorOf(req), req.body));
  });
  app.post('/rankings/recompute', { schema: { tags, body: rankingRecomputeSchema }, onRequest: guard }, async (req) =>
    ok(await rankings.recompute(actorOf(req), req.body)),
  );
  app.get(
    '/rankings/history',
    {
      schema: {
        tags,
        querystring: paginationSchema.extend({
          sportId: z.string().uuid().optional(),
          seasonId: z.string().uuid().optional(),
          player: z.string().trim().max(40).optional(),
          team: z.string().trim().max(80).optional(),
        }),
      },
      onRequest: guard,
    },
    async (req) => {
      const { items, total } = await rankings.history(req.query);
      return paged(items, total, req.query);
    },
  );
};
