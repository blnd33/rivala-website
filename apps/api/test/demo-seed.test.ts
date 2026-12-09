import { beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from '../prisma/seed/demo';
import { prisma } from '../src/db';
import { recomputeSeason } from '../src/modules/rankings/engine';
import { resetDb } from './helpers';

/** Comparable view of every ranking row in a season. */
async function snapshot(seasonId: string) {
  const rows = await prisma.ranking.findMany({ where: { seasonId } });
  return rows
    .map((r) =>
      [r.sportId, r.scope, r.scopeRef, r.playerId ?? r.teamId, r.points.toFixed(4), r.position ?? '-', r.matches, r.provisional, r.wins, r.draws, r.losses, r.established].join('|'),
    )
    .sort();
}

describe('demo seed', () => {
  beforeAll(async () => {
    await resetDb();
    expect(await seedDemo(() => undefined)).toBe(true);
  }, 300_000);

  it('builds rankings that a full recompute reproduces exactly', async () => {
    const season = (await prisma.season.findFirst({ where: { status: 'ACTIVE' } }))!;
    const closed = await prisma.season.count({ where: { status: 'CLOSED' } });
    expect(closed).toBe(1);
    const carried = await prisma.rankingHistory.count({ where: { seasonId: season.id, reason: { startsWith: 'carryover:' } } });
    expect(carried).toBeGreaterThan(0);

    const before = await snapshot(season.id);
    expect(before.length).toBeGreaterThan(50);
    const sports = await prisma.ranking.findMany({ where: { seasonId: season.id }, distinct: ['sportId'], select: { sportId: true } });
    for (const { sportId } of sports) {
      await prisma.$transaction((tx) => recomputeSeason(tx, { sportId, seasonId: season.id, actorId: null, reason: 'Demo seed consistency check' }), { timeout: 120_000 });
    }
    expect(await snapshot(season.id)).toEqual(before);
  }, 300_000);

  it('gives every team player one team per sport and valid sport answers', async () => {
    const memberships = await prisma.teamMember.findMany({ where: { leftAt: null }, include: { team: { select: { sportId: true } } } });
    const seen = new Set<string>();
    for (const m of memberships) {
      const key = `${m.playerId}:${m.team.sportId}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    const primaries = await prisma.playerSport.groupBy({ by: ['playerId'], where: { isPrimary: true }, _count: true });
    expect(primaries.every((p) => p._count === 1)).toBe(true);
  });

  it('refuses to load twice', async () => {
    const messages: string[] = [];
    expect(await seedDemo((m) => messages.push(m))).toBe(false);
    expect(messages[0]).toMatch(/already loaded/);
  });
});
