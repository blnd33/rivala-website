import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { prisma } from '../../db';
import { ok } from '../../lib/http';
import { badRequest } from '../../lib/errors';
import { requirePermission } from '../../plugins/auth';
import { getHome, getPlatformStats } from './service';

export const publicHomeRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/home', { schema: { tags: ['home'], summary: 'Everything the homepage shows' } }, async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=30, stale-while-revalidate=60');
    return ok(await getHome());
  });
  app.get('/stats', { schema: { tags: ['home'] } }, async () => ok(await getPlatformStats()));
};

const range = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() });
/** Longest period the dashboard charts day by day. */
export const MAX_DASHBOARD_DAYS = 731;

export const adminDashboardRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/dashboard', { schema: { tags: ['admin: dashboard'], querystring: range }, onRequest: requirePermission('admin.access') }, async (req) => {
    const to = req.query.to ?? new Date();
    const from = req.query.from ?? new Date(to.getTime() - 29 * 86400000);
    if (from > to) throw badRequest('INVALID_RANGE', 'The start date must be before the end date.');
    if (to.getTime() - from.getTime() > MAX_DASHBOARD_DAYS * 86400000) {
      throw badRequest('INVALID_RANGE', 'Choose a period of two years or less.');
    }
    const now = new Date();
    const [
      users, activePlayers, teams, activeTournaments, upcomingMatches, completedMatches, venues,
      newRegistrations, growth, sports, cities, matchApprovals, tournamentRegistrations,
    ] = await Promise.all([
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.user.count({ where: { deletedAt: null, status: 'ACTIVE', player: { isNot: null }, lastLoginAt: { gte: new Date(now.getTime() - 30 * 86400000) } } }),
      prisma.team.count({ where: { deletedAt: null } }),
      prisma.tournament.count({ where: { deletedAt: null, status: { in: ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS'] } } }),
      prisma.match.count({ where: { status: { in: ['SCHEDULED', 'CONFIRMED'] }, scheduledAt: { gte: now } } }),
      prisma.match.count({ where: { status: 'COMPLETED' } }),
      prisma.venue.count({ where: { deletedAt: null } }),
      prisma.user.count({ where: { deletedAt: null, createdAt: { gte: from, lte: to } } }),
      prisma.$queryRaw<{ day: Date; count: bigint }[]>`
        SELECT date_trunc('day', "createdAt") AS day, count(*) AS count
        FROM "User" WHERE "deletedAt" IS NULL AND "createdAt" BETWEEN ${from} AND ${to}
        GROUP BY 1 ORDER BY 1`,
      prisma.sport.findMany({
        where: { deletedAt: null },
        select: { name: true, slug: true, _count: { select: { playerSports: true, matches: true } } },
      }),
      prisma.city.findMany({ select: { name: true, _count: { select: { profiles: true, teams: true, venues: true } } } }),
      prisma.matchResult.count({ where: { status: 'SUBMITTED' } }),
      prisma.tournamentParticipant.count({ where: { status: 'PENDING' } }),
    ]);
    return ok({
      range: { from: from.toISOString(), to: to.toISOString() },
      totals: { users, activePlayers, teams, activeTournaments, upcomingMatches, completedMatches, venues },
      newRegistrations,
      userGrowth: growth.map((g) => ({ date: g.day.toISOString().slice(0, 10), count: Number(g.count) })),
      popularSports: sports
        .map((s) => ({ name: s.name, slug: s.slug, players: s._count.playerSports, matches: s._count.matches }))
        .sort((a, b) => b.players + b.matches - (a.players + a.matches))
        .slice(0, 9),
      activeCities: cities
        .map((c) => ({ name: c.name, count: c._count.profiles + c._count.teams + c._count.venues }))
        .filter((c) => c.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
      pending: { matchApprovals, tournamentRegistrations },
    });
  });
};
