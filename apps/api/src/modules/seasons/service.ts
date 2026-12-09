import { seasonCarryoverSchema, type SeasonCarryover } from '@rivala/shared';
import type { z } from 'zod';
import type { seasonInputSchema, seasonUpdateSchema } from '@rivala/shared';
import { prisma, type Prisma, type Tx } from '../../db';
import { conflict, notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';
import { seedStanding } from '../rankings/engine';
import { initialPoints, readRule } from '../rankings/methods';
import { refreshAllPositions } from '../rankings/positions';
import { invalidateHomeCache } from '../home/service';
import { hub } from '../realtime/hub';

/** `id` is null for system actions, such as the demo seed. */
type Actor = { id: string | null; ip?: string };
type SeasonInput = z.infer<typeof seasonInputSchema>;
type SeasonUpdate = z.infer<typeof seasonUpdateSchema>;

const publicSelect = { id: true, name: true, slug: true, startsAt: true, endsAt: true, status: true } as const;

export function listPublicSeasons() {
  return prisma.season.findMany({ where: { status: { in: ['ACTIVE', 'CLOSED'] } }, orderBy: { startsAt: 'desc' }, select: publicSelect });
}

export async function listAdminSeasons() {
  const seasons = await prisma.season.findMany({ orderBy: { startsAt: 'desc' }, include: { _count: { select: { matches: true, rankings: true } } } });
  return seasons.map(({ _count, ...s }) => ({ ...s, carryover: seasonCarryoverSchema.parse(s.carryover ?? {}), matches: _count.matches, rankings: _count.rankings }));
}

async function load(id: string) {
  const season = await prisma.season.findUnique({ where: { id } });
  if (!season) throw notFound('Season');
  return season;
}

const changed = () => {
  invalidateHomeCache();
  hub.publish('home:main', { kind: 'season' });
};

export async function createSeason(actor: Actor, input: SeasonInput) {
  return prisma.$transaction(async (tx) => {
    const season = await tx.season.create({ data: { ...input, carryover: input.carryover as Prisma.InputJsonValue, status: 'DRAFT' } });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'season.create', entity: 'Season', entityId: season.id, after: season });
    return season;
  });
}

/** Drafts can change freely; once a season has started only its name can change. */
export async function updateSeason(actor: Actor, id: string, input: SeasonUpdate) {
  const before = await load(id);
  const onlyName = Object.keys(input).every((k) => k === 'name');
  if (before.status !== 'DRAFT' && !onlyName) throw conflict('SEASON_STATE', 'Only the name of a started season can change.');
  const startsAt = input.startsAt ?? before.startsAt;
  const endsAt = input.endsAt ?? before.endsAt;
  if (startsAt >= endsAt) throw conflict('SEASON_STATE', 'The season must end after it starts.');
  return prisma.$transaction(async (tx) => {
    const after = await tx.season.update({
      where: { id },
      data: { ...input, ...(input.carryover ? { carryover: input.carryover as Prisma.InputJsonValue } : {}) },
    });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'season.update', entity: 'Season', entityId: id, before, after });
    return after;
  });
}

export async function deleteSeason(actor: Actor, id: string) {
  const before = await load(id);
  if (before.status !== 'DRAFT') throw conflict('SEASON_STATE', 'Only draft seasons can be deleted. Archive it instead.');
  await prisma.$transaction(async (tx) => {
    await tx.season.delete({ where: { id } });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'season.delete', entity: 'Season', entityId: id, before });
  });
  return { id };
}

/** Moves a season from one state to the next; fails if another request moved it first. */
async function transition(tx: Tx, id: string, from: 'DRAFT' | 'ACTIVE' | 'CLOSED', to: 'ACTIVE' | 'CLOSED' | 'ARCHIVED') {
  const moved = await tx.season.updateMany({
    where: { id, status: from },
    data: { status: to, ...(to === 'ACTIVE' ? { publishedAt: new Date() } : {}) },
  });
  if (moved.count !== 1) throw conflict('SEASON_STATE', `Only a ${from.toLowerCase()} season can be ${to === 'ACTIVE' ? 'activated' : to.toLowerCase()}.`);
}

/** Starting points in the new season for a subject that ended the last one on `old`. */
export function carriedPoints(carryover: SeasonCarryover, initial: number, old: number) {
  if (carryover.reset === 'none') return old;
  if (carryover.reset === 'hard') return initial;
  return Math.round(initial + ((old - initial) * carryover.carryoverPercent) / 100);
}

/**
 * Carries rating-based rankings (ELO, PERFORMANCE, TOURNAMENT_POINTS) from the last closed
 * season into a newly active one. Points tables (SEASONAL) always start empty, and a hard reset
 * starts everyone at the rule's initial value, so neither writes rows.
 */
async function carryOver(tx: Tx, season: { id: string; carryover: unknown; startsAt: Date }, actorId: string | null) {
  const carryover = seasonCarryoverSchema.parse(season.carryover ?? {});
  // Carried points are where the season starts, so the history row sits at the season's start
  // (or now, when a season is activated before its start date).
  const now = new Date();
  const at = season.startsAt < now ? season.startsAt : now;
  const from = await tx.season.findFirst({ where: { status: { in: ['CLOSED', 'ARCHIVED'] }, id: { not: season.id } }, orderBy: { endsAt: 'desc' } });
  if (!from || carryover.reset === 'hard') return { from: from?.id ?? null, rows: 0 };

  const rules = await tx.rankingRule.findMany({ where: { active: true, method: { in: ['ELO', 'PERFORMANCE', 'TOURNAMENT_POINTS'] }, sport: { deletedAt: null } } });
  let rows = 0;
  for (const ruleRow of rules) {
    const rule = readRule(ruleRow.method, ruleRow.parameters);
    const initial = initialPoints(rule);
    const finals = await tx.ranking.findMany({ where: { sportId: ruleRow.sportId, seasonId: from.id, scope: 'GLOBAL' } });
    for (const r of finals) {
      await seedStanding(tx, {
        sportId: ruleRow.sportId,
        seasonId: season.id,
        subject: r.playerId ? { kind: 'player', id: r.playerId } : { kind: 'team', id: r.teamId! },
        points: carriedPoints(carryover, initial, r.points),
        established: r.established,
        fromSeasonId: from.id,
        actorId,
        at,
      });
      rows += 1;
    }
    if (finals.length) await refreshAllPositions(tx, ruleRow.sportId, season.id, rule.method);
  }
  return { from: from.id, rows };
}

export async function activateSeason(actor: Actor, id: string) {
  await load(id);
  const result = await prisma
    .$transaction(
      async (tx) => {
        const active = await tx.season.findFirst({ where: { status: 'ACTIVE' }, select: { name: true } });
        if (active) throw conflict('SEASON_STATE', `Close "${active.name}" before activating another season.`);
        await transition(tx, id, 'DRAFT', 'ACTIVE');
        const season = await tx.season.findUniqueOrThrow({ where: { id } });
        const carried = await carryOver(tx, season, actor.id);
        await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'season.activate', entity: 'Season', entityId: id, after: { status: 'ACTIVE', carriedFrom: carried.from, carriedRows: carried.rows } });
        return { ...season, carried };
      },
      { timeout: 120_000 },
    )
    .catch((e: unknown) => {
      // Two activations racing: the single-active-season index stops the second one.
      if (e && typeof e === 'object' && 'code' in e && e.code === 'P2002') throw conflict('SEASON_STATE', 'Another season was activated at the same time.');
      throw e;
    });
  changed();
  return result;
}

export async function closeSeason(actor: Actor, id: string) {
  await prisma.$transaction(async (tx) => {
    await transition(tx, id, 'ACTIVE', 'CLOSED');
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'season.close', entity: 'Season', entityId: id, before: { status: 'ACTIVE' }, after: { status: 'CLOSED' } });
  });
  changed();
  return load(id);
}

export async function archiveSeason(actor: Actor, id: string) {
  await prisma.$transaction(async (tx) => {
    await transition(tx, id, 'CLOSED', 'ARCHIVED');
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'season.archive', entity: 'Season', entityId: id, before: { status: 'CLOSED' }, after: { status: 'ARCHIVED' } });
  });
  changed();
  return load(id);
}
