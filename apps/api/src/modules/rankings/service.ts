import type { RankingRowDto, RankingTableDto } from '@rivala/shared';
import { prisma, type Prisma } from '../../db';
import { badRequest, notFound } from '../../lib/errors';
import { skipTake } from '../../lib/http';
import { playerSummarySelect, toPlayerSummary } from '../players/serialize';
import { visiblePlayer } from '../players/service';
import { adjustRanking, recomputeSeason } from './engine';
import { publishRankingChanges } from './events';
import { invalidateHomeCache } from '../home/service';
import { hub } from '../realtime/hub';

type Actor = { id: string; ip?: string };

export async function resolveSeason(slug?: string) {
  const season = slug
    ? await prisma.season.findFirst({ where: { slug, status: { in: ['ACTIVE', 'CLOSED'] } } })
    : await prisma.season.findFirst({ where: { status: 'ACTIVE' } });
  if (slug && !season) throw notFound('Season');
  return season;
}

/** Rows a public table may list: the subject is still in this place and allows being found by it. */
function listedWhere(scope: 'GLOBAL' | 'COUNTRY' | 'CITY', ref: string, subject: 'player' | 'team'): Prisma.RankingWhereInput {
  if (subject === 'team') {
    const place = scope === 'CITY' ? { cityId: ref } : scope === 'COUNTRY' ? { OR: [{ countryId: ref }, { city: { countryId: ref } }] } : {};
    return { team: { deletedAt: null, ...place } };
  }
  const profile: Prisma.UserProfileWhereInput | null =
    scope === 'CITY'
      ? { cityId: ref, NOT: { privacy: { path: ['showCity'], equals: false } } }
      : scope === 'COUNTRY'
        ? { OR: [{ city: { countryId: ref } }, { cityId: null, countryId: ref }] }
        : null;
  return { player: { AND: [visiblePlayer, ...(profile ? [{ user: { profile } }] : [])] } };
}

export async function getRankingTable(q: {
  sport: string;
  season?: string;
  scope: 'GLOBAL' | 'COUNTRY' | 'CITY';
  ref?: string;
  subject?: 'player' | 'team';
  provisional: boolean;
  page: number;
  pageSize: number;
}): Promise<{ table: RankingTableDto; total: number }> {
  const sport = await prisma.sport.findFirst({ where: { slug: q.sport, enabled: true, deletedAt: null }, select: { id: true, slug: true, name: true, icon: true, type: true } });
  if (!sport) throw notFound('Sport');
  const season = await resolveSeason(q.season);
  const subject = q.subject ?? (sport.type === 'TEAM' ? 'team' : 'player');

  let ref: { id: string; slug: string; name: string } | null = null;
  if (q.scope !== 'GLOBAL') {
    if (!q.ref) throw badRequest('MISSING_REF', 'Choose a country or city.');
    if (q.scope === 'COUNTRY') {
      const c = await prisma.country.findFirst({ where: { code: q.ref.toUpperCase(), enabled: true } });
      if (!c) throw notFound('Country');
      ref = { id: c.id, slug: c.code, name: c.name };
    } else {
      const c = await prisma.city.findFirst({ where: { slug: q.ref, enabled: true } });
      if (!c) throw notFound('City');
      ref = { id: c.id, slug: c.slug, name: c.name };
    }
  }

  const table: RankingTableDto = {
    sport,
    season: season ? { slug: season.slug, name: season.name, status: season.status } : null,
    scope: q.scope,
    ref: ref ? { slug: ref.slug, name: ref.name } : null,
    subject,
    rows: [],
  };
  if (!season) return { table, total: 0 };

  const where: Prisma.RankingWhereInput = {
    sportId: sport.id,
    seasonId: season.id,
    scope: q.scope,
    scopeRef: ref?.id ?? 'global',
    ...(subject === 'player' ? { playerId: { not: null } } : { teamId: { not: null } }),
    ...(q.provisional ? { provisional: true, ...listedWhere(q.scope, ref?.id ?? 'global', subject) } : { position: { not: null } }),
  };
  const [total, rows] = await Promise.all([
    prisma.ranking.count({ where }),
    prisma.ranking.findMany({
      where,
      orderBy: q.provisional ? [{ points: 'desc' }, { id: 'asc' }] : [{ position: 'asc' }, { points: 'desc' }, { id: 'asc' }],
      ...skipTake(q),
      include: {
        player: { select: playerSummarySelect },
        team: { select: { id: true, slug: true, name: true, logoUrl: true, city: { select: { name: true } } } },
      },
    }),
  ]);
  table.rows = rows.map(
    (r): RankingRowDto => ({
      position: r.position,
      previousPosition: r.previousPosition,
      points: Math.round(r.points),
      matches: r.matches,
      wins: r.wins,
      losses: r.losses,
      draws: r.draws,
      streak: r.streak,
      provisional: r.provisional,
      ...(r.player ? { player: toPlayerSummary(r.player) } : {}),
      ...(r.team ? { team: { id: r.team.id, slug: r.team.slug, name: r.team.name, logoUrl: r.team.logoUrl, city: r.team.city?.name ?? null } } : {}),
    }),
  );
  return { table, total };
}

export async function adjust(
  actor: Actor,
  input: { sportId: string; seasonId: string; playerId?: string; teamId?: string; pointsDelta: number; reason: string },
) {
  const subject = input.playerId ? { kind: 'player' as const, id: input.playerId } : { kind: 'team' as const, id: input.teamId! };
  const exists = subject.kind === 'player'
    ? await prisma.player.count({ where: { id: subject.id } })
    : await prisma.team.count({ where: { id: subject.id } });
  if (!exists) throw notFound(subject.kind === 'player' ? 'Player' : 'Team');
  const outcome = await prisma.$transaction((tx) =>
    adjustRanking(tx, { sportId: input.sportId, seasonId: input.seasonId, subject, pointsDelta: input.pointsDelta, reason: input.reason, actorId: actor.id, ip: actor.ip }),
  );
  await publishRankingChanges(outcome, { adjusted: { reason: input.reason } });
  return outcome.changes[0];
}

export async function recompute(actor: Actor, input: { sportId: string; seasonId: string; reason: string }) {
  const result = await prisma.$transaction((tx) => recomputeSeason(tx, { ...input, actorId: actor.id, ip: actor.ip }), { timeout: 600_000 });
  // A rebuild sends no per-player notifications; open pages just reload the table.
  const sport = await prisma.sport.findUnique({ where: { id: input.sportId }, select: { slug: true } });
  invalidateHomeCache();
  if (sport) hub.publish(`ranking:${sport.slug}`, { kind: 'ranking', sport: sport.slug, seasonId: input.seasonId });
  hub.publish('home:main', { kind: 'ranking' });
  return result;
}

export async function history(q: { sportId?: string; seasonId?: string; player?: string; team?: string; page: number; pageSize: number }) {
  const where: Prisma.RankingHistoryWhereInput = {
    ...(q.sportId ? { sportId: q.sportId } : {}),
    ...(q.seasonId ? { seasonId: q.seasonId } : {}),
    ...(q.player ? { player: { OR: [{ rivalaId: q.player.toUpperCase() }, { user: { username: q.player.toLowerCase() } }] } } : {}),
    ...(q.team ? { team: { slug: q.team } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.rankingHistory.count({ where }),
    prisma.rankingHistory.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...skipTake(q),
      include: {
        player: { select: playerSummarySelect },
        team: { select: { slug: true, name: true } },
        season: { select: { name: true } },
        match: { select: { id: true, endedAt: true } },
      },
    }),
  ]);
  const actorIds = [...new Set(rows.map((r) => r.actorId).filter((id): id is string => Boolean(id)))];
  const actors = actorIds.length ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, username: true } }) : [];
  const sports = await prisma.sport.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.sportId))] } }, select: { id: true, name: true } });
  return {
    total,
    items: rows.map((r) => ({
      id: r.id,
      at: r.createdAt.toISOString(),
      sport: sports.find((s) => s.id === r.sportId)?.name ?? null,
      season: r.season.name,
      player: r.player ? toPlayerSummary(r.player) : null,
      team: r.team,
      pointsBefore: Math.round(r.pointsBefore),
      pointsAfter: Math.round(r.pointsAfter),
      positionBefore: r.positionBefore,
      positionAfter: r.positionAfter,
      kind: r.matchId ? 'match' : r.reason.startsWith('carryover:') ? 'carryover' : 'adjustment',
      reason: r.reason,
      actor: actors.find((a) => a.id === r.actorId)?.username ?? null,
    })),
  };
}
