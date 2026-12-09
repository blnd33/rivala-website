import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { adjustRanking, applyResult, recomputeSeason } from '../src/modules/rankings/engine';
import { milestoneFor } from '../src/modules/rankings/events';
import { refreshAllPositions } from '../src/modules/rankings/positions';
import { createUser, resetDb } from './helpers';
import { createCities, createPlayer, createResult, createSeason, createSport, createTeam } from './fixtures';

const apply = (id: string) => prisma.$transaction((tx) => applyResult(tx, id));

async function table(sportId: string, seasonId: string) {
  const rows = await prisma.ranking.findMany({ where: { sportId, seasonId }, orderBy: [{ scope: 'asc' }, { scopeRef: 'asc' }, { playerId: 'asc' }, { teamId: 'asc' }] });
  return rows.map(({ id, createdAt, updatedAt, ...r }) => r);
}

beforeEach(resetDb);

describe('applyResult', () => {
  it('ranks both players in every scope with the same points and records history', async () => {
    const { duhok, iraq } = await createCities();
    const sport = await createSport();
    const season = await createSeason();
    const a = await createPlayer({ cityId: duhok.id });
    const b = await createPlayer({ cityId: duhok.id });
    const r = await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' });

    const out = await apply(r.id);
    expect(out.applied).toBe(true);
    const rows = await prisma.ranking.findMany({ where: { playerId: a.id } });
    expect(rows.map((x) => [x.scope, x.scopeRef]).sort()).toEqual([['CITY', duhok.id], ['COUNTRY', iraq.id], ['GLOBAL', 'global']].sort());
    expect(new Set(rows.map((x) => x.points))).toEqual(new Set([1216]));
    expect(rows.every((x) => x.position === 1 && x.wins === 1 && x.matches === 1 && x.streak === 1)).toBe(true);
    const loser = await prisma.ranking.findFirst({ where: { playerId: b.id, scope: 'GLOBAL' } });
    expect(loser).toMatchObject({ points: 1184, position: 2, losses: 1, streak: -1 });

    const history = await prisma.rankingHistory.findMany({ where: { matchId: r.matchId } });
    expect(history).toHaveLength(2);
    expect(history.every((h) => h.reason === `match:${r.matchId}` && h.seasonId === season.id)).toBe(true);
    expect(history.find((h) => h.playerId === a.id)).toMatchObject({ pointsBefore: 1200, pointsAfter: 1216, positionBefore: null, positionAfter: 1 });
  });

  it('changes nothing when the same result is applied twice', async () => {
    const sport = await createSport();
    const season = await createSeason();
    const [a, b] = [await createPlayer(), await createPlayer()];
    const r = await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' });
    await apply(r.id);
    const before = await table(sport.id, season.id);
    const again = await apply(r.id);
    expect(again.applied).toBe(false);
    expect(await table(sport.id, season.id)).toEqual(before);
    expect(await prisma.rankingHistory.count()).toBe(2);
  });

  it('serializes two applies of the same result that race', async () => {
    const sport = await createSport();
    await createSeason();
    const [a, b] = [await createPlayer(), await createPlayer()];
    const r = await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' });
    const outs = await Promise.all([apply(r.id), apply(r.id)]);
    expect(outs.filter((o) => o.applied)).toHaveLength(1);
    expect(await prisma.rankingHistory.count()).toBe(2);
  });

  it('gives the same table for concurrent applies as for sequential ones', async () => {
    const sport = await createSport();
    const season = await createSeason();
    const p = await Promise.all([1, 2, 3, 4].map(() => createPlayer()));
    const r1 = await createResult({ sportId: sport.id, home: [p[0].id], away: [p[1].id], winner: 'HOME' });
    const r2 = await createResult({ sportId: sport.id, home: [p[2].id], away: [p[3].id], winner: 'AWAY' });
    await Promise.all([apply(r1.id), apply(r2.id)]);
    const concurrent = (await table(sport.id, season.id)).map(({ previousPosition, ...r }) => r);

    await prisma.rankingHistory.deleteMany();
    await prisma.ranking.deleteMany();
    await apply(r1.id);
    await apply(r2.id);
    expect((await table(sport.id, season.id)).map(({ previousPosition, ...r }) => r)).toEqual(concurrent);
  });

  it('skips friendlies unless the rule counts them', async () => {
    const sport = await createSport();
    await createSeason();
    const [a, b] = [await createPlayer(), await createPlayer()];
    const r = await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME', kind: 'FRIENDLY' });
    expect((await apply(r.id)).applied).toBe(false);
    expect(await prisma.ranking.count()).toBe(0);

    const counting = await createSport({ countFriendlies: true });
    const r2 = await createResult({ sportId: counting.id, home: [a.id], away: [b.id], winner: 'HOME', kind: 'FRIENDLY' });
    expect((await apply(r2.id)).applied).toBe(true);
  });

  it('refuses a result that is not approved', async () => {
    const sport = await createSport();
    await createSeason();
    const [a, b] = [await createPlayer(), await createPlayer()];
    const r = await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' });
    await prisma.matchResult.update({ where: { id: r.id }, data: { status: 'SUBMITTED', approvedKey: null } });
    await expect(apply(r.id)).rejects.toMatchObject({ code: 'RESULT_NOT_APPROVED' });
  });

  it('refuses a match in a closed season', async () => {
    const sport = await createSport();
    const closed = await createSeason({ status: 'CLOSED' });
    const [a, b] = [await createPlayer(), await createPlayer()];
    const r = await createResult({ sportId: sport.id, seasonId: closed.id, home: [a.id], away: [b.id], winner: 'HOME' });
    await expect(apply(r.id)).rejects.toMatchObject({ code: 'SEASON_CLOSED' });
  });

  it('keeps players provisional with no position until they reach minMatches', async () => {
    const sport = await createSport({ minMatches: 2 });
    await createSeason();
    const [a, b] = [await createPlayer(), await createPlayer()];
    await apply((await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' })).id);
    let row = await prisma.ranking.findFirst({ where: { playerId: a.id, scope: 'GLOBAL' } });
    expect(row).toMatchObject({ provisional: true, established: false, position: null });
    await apply((await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'AWAY' })).id);
    row = await prisma.ranking.findFirst({ where: { playerId: a.id, scope: 'GLOBAL' } });
    expect(row).toMatchObject({ provisional: false, established: true, matches: 2 });
    expect(row!.position).not.toBeNull();
  });

  it('ranks teams for team sports and tracks goals for and against', async () => {
    const sport = await createSport({ type: 'TEAM', method: 'SEASONAL', parameters: { win: 3, draw: 1, loss: 0 } });
    const season = await createSeason();
    const [t1, t2] = [await createTeam(sport.id), await createTeam(sport.id)];
    await apply((await createResult({ sportId: sport.id, teams: true, home: [t1.id], away: [t2.id], winner: 'HOME', homeScore: 3, awayScore: 1 })).id);
    const row = await prisma.ranking.findFirst({ where: { teamId: t1.id, seasonId: season.id, scope: 'GLOBAL' } });
    expect(row).toMatchObject({ points: 3, scoreFor: 3, scoreAgainst: 1, position: 1 });
  });

  it('keeps previousPosition for subjects who did not move', async () => {
    const sport = await createSport();
    const season = await createSeason();
    const p = await Promise.all([1, 2, 3].map(() => createPlayer()));
    await apply((await createResult({ sportId: sport.id, home: [p[0].id], away: [p[1].id], winner: 'HOME' })).id);
    // p0 1216 (1st), p1 1184 (2nd). p2 beats p1: p2 joins at 2nd, p1 drops to 3rd; p0 stays 1st.
    await apply((await createResult({ sportId: sport.id, home: [p[2].id], away: [p[1].id], winner: 'HOME' })).id);
    const rows = await prisma.ranking.findMany({ where: { seasonId: season.id, scope: 'GLOBAL' } });
    const byId = new Map(rows.map((r) => [r.playerId, r]));
    expect(byId.get(p[0].id)).toMatchObject({ position: 1, previousPosition: null });
    expect(byId.get(p[1].id)).toMatchObject({ position: 3, previousPosition: 2 });
  });

  it('leaves a player out of the city list when they hide their city', async () => {
    const { duhok } = await createCities();
    const sport = await createSport();
    const season = await createSeason();
    const a = await createPlayer({ cityId: duhok.id, showCity: false });
    const b = await createPlayer({ cityId: duhok.id });
    await apply((await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' })).id);
    const city = await prisma.ranking.findMany({ where: { seasonId: season.id, scope: 'CITY' } });
    expect(city.find((r) => r.playerId === a.id)?.position).toBeNull();
    expect(city.find((r) => r.playerId === b.id)?.position).toBe(1);
    const global = await prisma.ranking.findFirst({ where: { playerId: a.id, scope: 'GLOBAL' } });
    expect(global?.position).toBe(1);

    // Showing the city again only needs a re-rank, not a recompute.
    await prisma.userProfile.updateMany({ where: { user: { player: { id: a.id } } }, data: { privacy: { showAge: false, showCity: true, showFollowers: true } } });
    await prisma.$transaction((tx) => refreshAllPositions(tx, sport.id, season.id, 'ELO'));
    expect((await prisma.ranking.findFirst({ where: { playerId: a.id, scope: 'CITY' } }))?.position).toBe(1);
  });
});

describe('adjustRanking', () => {
  it('writes history with the reason and an audit row, and re-ranks', async () => {
    const admin = await createUser({ roles: ['super_admin'] });
    const sport = await createSport();
    const season = await createSeason();
    const [a, b] = [await createPlayer(), await createPlayer()];
    await apply((await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' })).id);

    await prisma.$transaction((tx) =>
      adjustRanking(tx, { sportId: sport.id, seasonId: season.id, subject: { kind: 'player', id: b.id }, pointsDelta: 50, reason: 'Walkover awarded by league', actorId: admin.id }),
    );
    const row = await prisma.ranking.findFirst({ where: { playerId: b.id, scope: 'GLOBAL' } });
    expect(row).toMatchObject({ points: 1234, position: 1, matches: 1 });
    const h = await prisma.rankingHistory.findFirst({ where: { playerId: b.id, matchId: null } });
    expect(h).toMatchObject({ reason: 'Walkover awarded by league', actorId: admin.id, pointsBefore: 1184, pointsAfter: 1234, positionBefore: 2, positionAfter: 1 });
    expect(await prisma.auditLog.count({ where: { action: 'ranking.adjust', actorId: admin.id } })).toBe(1);
  });

  it('refuses adjustments in a closed season', async () => {
    const admin = await createUser({ roles: ['super_admin'] });
    const sport = await createSport();
    const season = await createSeason({ status: 'CLOSED' });
    const a = await createPlayer();
    await expect(
      prisma.$transaction((tx) =>
        adjustRanking(tx, { sportId: sport.id, seasonId: season.id, subject: { kind: 'player', id: a.id }, pointsDelta: 5, reason: 'Late correction', actorId: admin.id }),
      ),
    ).rejects.toMatchObject({ code: 'SEASON_CLOSED' });
  });
});

describe('recomputeSeason', () => {
  it('rebuilds exactly the table that incremental applies produced', async () => {
    const admin = await createUser({ roles: ['super_admin'] });
    const { duhok, erbil } = await createCities();
    const sport = await createSport({ minMatches: 3, parameters: { initial: 1200, kFactor: 32, provisionalKFactor: 48 } });
    const season = await createSeason();
    const players = await Promise.all(Array.from({ length: 8 }, (_, i) => createPlayer({ cityId: i % 2 ? duhok.id : erbil.id })));
    // Deterministic pseudo-random fixtures: 40 matches.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 40; i++) {
      const h = Math.floor(rnd() * 8);
      const a = (h + 1 + Math.floor(rnd() * 7)) % 8;
      // Approvals carry real time, so results after the adjustment are dated after it.
      const at = new Date(Date.now() + (i - 40) * 60_000 + (i > 20 ? 3_600_000 : 0));
      const r = await createResult({ sportId: sport.id, home: [players[h].id], away: [players[a].id], winner: rnd() < 0.15 ? null : rnd() < 0.5 ? 'HOME' : 'AWAY', at });
      await apply(r.id);
      if (i === 20) {
        await prisma.$transaction((tx) =>
          adjustRanking(tx, { sportId: sport.id, seasonId: season.id, subject: { kind: 'player', id: players[3].id }, pointsDelta: -25, reason: 'Conduct penalty from referee', actorId: admin.id }),
        );
      }
    }
    const incremental = await table(sport.id, season.id);
    const historyBefore = await prisma.rankingHistory.findMany({ orderBy: [{ createdAt: 'asc' }, { playerId: 'asc' }], select: { playerId: true, matchId: true, pointsBefore: true, pointsAfter: true, positionBefore: true, positionAfter: true, reason: true } });

    await prisma.$transaction((tx) => recomputeSeason(tx, { sportId: sport.id, seasonId: season.id, actorId: admin.id, reason: 'Verify rebuild matches live table' }), { timeout: 60000 });

    expect(await table(sport.id, season.id)).toEqual(incremental);
    const historyAfter = await prisma.rankingHistory.findMany({ orderBy: [{ createdAt: 'asc' }, { playerId: 'asc' }], select: { playerId: true, matchId: true, pointsBefore: true, pointsAfter: true, positionBefore: true, positionAfter: true, reason: true } });
    expect(historyAfter).toEqual(historyBefore);
    expect(await prisma.auditLog.count({ where: { action: 'ranking.recompute' } })).toBe(1);
  });

  it('applies a changed rule to past results', async () => {
    const sport = await createSport();
    const season = await createSeason();
    const [a, b] = [await createPlayer(), await createPlayer()];
    await apply((await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' })).id);
    await prisma.rankingRule.updateMany({ where: { sportId: sport.id }, data: { parameters: { initial: 1200, kFactor: 16 } } });
    await prisma.$transaction((tx) => recomputeSeason(tx, { sportId: sport.id, seasonId: season.id, actorId: null, reason: 'Lower k-factor for the league' }));
    expect((await prisma.ranking.findFirst({ where: { playerId: a.id, scope: 'GLOBAL' } }))?.points).toBe(1208);
  });
});

describe('milestones', () => {
  const change = (positionBefore: number | null, positionAfter: number | null) => ({
    subject: { kind: 'player' as const, id: 'x' },
    pointsBefore: 0,
    pointsAfter: 0,
    positionBefore,
    positionAfter,
  });

  it('notifies on entering the top 10 once, not on moving within it', () => {
    expect(milestoneFor(change(12, 9), false)).toBe('ranking.top10');
    expect(milestoneFor(change(null, 4), false)).toBe('ranking.top10');
    expect(milestoneFor(change(8, 7), false)).toBeNull();
    expect(milestoneFor(change(2, 1), false)).toBe('ranking.first');
    expect(milestoneFor(change(1, 1), false)).toBeNull();
    expect(milestoneFor(change(5, 5), true)).toBe('ranking.adjusted');
  });
});
