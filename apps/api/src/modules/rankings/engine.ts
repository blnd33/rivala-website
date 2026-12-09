import type { Tx } from '../../db';
import { conflict, notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';
import { calculate, initialPoints, readRule, type Result, type Rule, type SubjectState } from './methods';
import { refreshAllPositions, refreshPositions } from './positions';
import { GLOBAL, scopesFor, subjectWhere, type ScopeKey, type Subject } from './scopes';

/**
 * The ranking engine. Every change goes through here and leaves a RankingHistory row with a
 * reason: `match:<id>` for results, `carryover:<seasonId>` for season starts, and the admin's
 * own words for manual adjustments.
 *
 * Callers run these inside a transaction and, once it commits, pass the returned change list
 * to `publishRankingChanges` (events.ts).
 */

export interface RankingChange {
  subject: Subject;
  pointsBefore: number;
  pointsAfter: number;
  positionBefore: number | null;
  positionAfter: number | null;
}

export interface EngineOutcome {
  applied: boolean;
  sportId: string;
  seasonId: string | null;
  changes: RankingChange[];
}

const CARRYOVER_PREFIX = 'carryover:';
export const matchReason = (matchId: string) => `match:${matchId}`;
export const carryoverReason = (fromSeasonId: string) => `${CARRYOVER_PREFIX}${fromSeasonId}`;

/** Serializes every ranking write for one sport and season, so concurrent applies cannot interleave. */
async function lockTable(tx: Tx, sportId: string, seasonId: string) {
  await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext($1))`, `ranking:${sportId}:${seasonId}`);
}

async function activeRule(tx: Tx, sportId: string) {
  const row = await tx.rankingRule.findFirst({ where: { sportId, active: true }, orderBy: { createdAt: 'desc' } });
  return row ? { row, rule: readRule(row.method, row.parameters) } : null;
}

/** A season that accepts ranking changes. Closed and archived seasons are frozen. */
async function openSeason(tx: Tx, seasonId: string) {
  const season = await tx.season.findUnique({ where: { id: seasonId } });
  if (!season) throw notFound('Season');
  if (season.status === 'CLOSED' || season.status === 'ARCHIVED') throw conflict('SEASON_CLOSED', 'This season is closed and its rankings are final.');
  if (season.status !== 'ACTIVE') throw conflict('SEASON_STATE', 'Rankings only change in the active season.');
  return season;
}

/**
 * The season a match counts towards: its own season, else the active or closed season whose
 * dates contain the end of the match, else the active season.
 */
export async function seasonForMatch(tx: Tx, match: { seasonId: string | null; endedAt: Date | null; scheduledAt: Date }) {
  if (match.seasonId) return tx.season.findUnique({ where: { id: match.seasonId } });
  const at = match.endedAt ?? match.scheduledAt;
  const byDate = await tx.season.findFirst({
    where: { status: { in: ['ACTIVE', 'CLOSED'] }, startsAt: { lte: at }, endsAt: { gte: at } },
    orderBy: { startsAt: 'desc' },
  });
  return byDate ?? tx.season.findFirst({ where: { status: 'ACTIVE' } });
}

/** True once the subject has been established in this sport in any other season. */
async function establishedElsewhere(tx: Tx, sportId: string, seasonId: string, subject: Subject) {
  const row = await tx.ranking.findFirst({
    where: { sportId, seasonId: { not: seasonId }, scope: 'GLOBAL', established: true, ...subjectWhere(subject) },
    select: { id: true },
  });
  return Boolean(row);
}

interface Standing {
  points: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  scoreFor: number;
  scoreAgainst: number;
  established: boolean;
  position: number | null;
}

/** The subject's current global row in this season, or a fresh one at the rule's initial points. */
async function currentStanding(tx: Tx, sportId: string, seasonId: string, subject: Subject, rule: Rule): Promise<Standing> {
  const row = await tx.ranking.findFirst({ where: { sportId, seasonId, ...GLOBAL, ...subjectWhere(subject) } });
  if (row) return row;
  return {
    points: initialPoints(rule),
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    streak: 0,
    scoreFor: 0,
    scoreAgainst: 0,
    established: await establishedElsewhere(tx, sportId, seasonId, subject),
    position: null,
  };
}

/**
 * Writes a subject's standing to every scope it is ranked in (same numbers everywhere; only
 * positions differ) and returns the scopes touched, for re-ranking.
 */
async function writeStanding(tx: Tx, sportId: string, seasonId: string, subject: Subject, s: Standing): Promise<ScopeKey[]> {
  const keys = await scopesFor(tx, subject);
  const data = {
    points: s.points,
    matches: s.matches,
    wins: s.wins,
    losses: s.losses,
    draws: s.draws,
    streak: s.streak,
    scoreFor: s.scoreFor,
    scoreAgainst: s.scoreAgainst,
    established: s.established,
    provisional: !s.established,
  };
  for (const key of keys) {
    const where = { sportId, seasonId, scope: key.scope, scopeRef: key.scopeRef, ...subjectWhere(subject) };
    const existing = await tx.ranking.findFirst({ where, select: { id: true } });
    if (existing) await tx.ranking.update({ where: { id: existing.id }, data });
    else await tx.ranking.create({ data: { ...where, ...data, position: null } });
  }
  return keys;
}

async function rerank(tx: Tx, sportId: string, seasonId: string, rule: Rule, touched: { key: ScopeKey; subject: 'player' | 'team' }[]) {
  const seen = new Set<string>();
  for (const t of touched) {
    const id = `${t.subject}|${t.key.scope}|${t.key.scopeRef}`;
    if (seen.has(id)) continue;
    seen.add(id);
    await refreshPositions(tx, { sportId, seasonId, key: t.key, subject: t.subject, method: rule.method });
  }
}

async function globalPosition(tx: Tx, sportId: string, seasonId: string, subject: Subject) {
  const row = await tx.ranking.findFirst({ where: { sportId, seasonId, ...GLOBAL, ...subjectWhere(subject) }, select: { position: true } });
  return row?.position ?? null;
}

const nextStreak = (streak: number, result: Result) =>
  result === 'W' ? (streak > 0 ? streak + 1 : 1) : result === 'L' ? (streak < 0 ? streak - 1 : -1) : 0;

/**
 * Applies one APPROVED result. Safe to call more than once: a match that already has history
 * in its season returns `{ applied: false }` and changes nothing.
 */
export async function applyResult(tx: Tx, resultId: string, opts: { lockHeld?: boolean } = {}): Promise<EngineOutcome> {
  const result = await tx.matchResult.findUnique({
    where: { id: resultId },
    include: { match: { include: { participants: true, sport: { select: { id: true, type: true } } } } },
  });
  if (!result) throw notFound('Match result');
  const { match } = result;
  const none: EngineOutcome = { applied: false, sportId: match.sportId, seasonId: null, changes: [] };
  if (result.status !== 'APPROVED') throw conflict('RESULT_NOT_APPROVED', 'Only approved results count towards rankings.');

  const ruled = await activeRule(tx, match.sportId);
  if (!ruled) return none;
  if (match.kind === 'FRIENDLY' && !ruled.row.countFriendlies) return none;

  const season = await seasonForMatch(tx, match);
  if (!season) throw conflict('NO_ACTIVE_SEASON', 'There is no active season to rank this match in.');
  await openSeason(tx, season.id);
  if (!opts.lockHeld) await lockTable(tx, match.sportId, season.id);

  const done = await tx.rankingHistory.findFirst({ where: { matchId: match.id, seasonId: season.id }, select: { id: true } });
  if (done) return { ...none, seasonId: season.id };

  const kind: Subject['kind'] = match.sport.type === 'TEAM' ? 'team' : 'player';
  const sideOf = (side: 'HOME' | 'AWAY'): Subject[] =>
    match.participants
      .filter((p) => p.side === side)
      .map((p) => (kind === 'team' ? p.teamId : p.playerId))
      .filter((id): id is string => Boolean(id))
      .map((id) => ({ kind, id }) as Subject);
  const home = sideOf('HOME');
  const away = sideOf('AWAY');
  if (!home.length || !away.length) return { ...none, seasonId: season.id };

  const { rule, row: ruleRow } = ruled;
  const standings = new Map<string, Standing>();
  for (const s of [...home, ...away]) standings.set(s.id, await currentStanding(tx, match.sportId, season.id, s, rule));
  const state = (list: Subject[]): SubjectState[] =>
    list.map((s) => ({ id: s.id, points: standings.get(s.id)!.points, established: standings.get(s.id)!.established }));

  const calc = calculate(rule, state(home), state(away), {
    winnerSide: result.winnerSide,
    homeScore: result.homeScore,
    awayScore: result.awayScore,
  });

  const touched: { key: ScopeKey; subject: Subject['kind'] }[] = [];
  const pending: { subject: Subject; before: Standing; after: Standing }[] = [];
  for (const [list, side] of [[home, calc.home], [away, calc.away]] as const) {
    for (const subject of list) {
      const before = standings.get(subject.id)!;
      const matches = before.matches + 1;
      const after: Standing = {
        points: before.points + (side.deltas.get(subject.id) ?? 0),
        matches,
        wins: before.wins + (side.result === 'W' ? 1 : 0),
        losses: before.losses + (side.result === 'L' ? 1 : 0),
        draws: before.draws + (side.result === 'D' ? 1 : 0),
        streak: nextStreak(before.streak, side.result),
        scoreFor: before.scoreFor + side.scoreFor,
        scoreAgainst: before.scoreAgainst + side.scoreAgainst,
        established: before.established || matches >= ruleRow.minMatches,
        position: before.position,
      };
      const keys = await writeStanding(tx, match.sportId, season.id, subject, after);
      keys.forEach((key) => touched.push({ key, subject: kind }));
      pending.push({ subject, before, after });
    }
  }
  await rerank(tx, match.sportId, season.id, rule, touched);

  const at = result.approvedAt ?? match.endedAt ?? new Date();
  const changes: RankingChange[] = [];
  for (const p of pending) {
    const positionAfter = await globalPosition(tx, match.sportId, season.id, p.subject);
    changes.push({ subject: p.subject, pointsBefore: p.before.points, pointsAfter: p.after.points, positionBefore: p.before.position, positionAfter });
    await tx.rankingHistory.create({
      data: {
        sportId: match.sportId,
        seasonId: season.id,
        ...subjectWhere(p.subject),
        matchId: match.id,
        pointsBefore: p.before.points,
        pointsAfter: p.after.points,
        positionBefore: p.before.position,
        positionAfter,
        reason: matchReason(match.id),
        createdAt: at,
      },
    });
  }
  return { applied: true, sportId: match.sportId, seasonId: season.id, changes };
}

/** Adds (or removes) points without a match. Also used to replay adjustments during a recompute. */
async function shiftPoints(tx: Tx, sportId: string, seasonId: string, rule: Rule, subject: Subject, delta: number) {
  const before = await currentStanding(tx, sportId, seasonId, subject, rule);
  const after = { ...before, points: before.points + delta };
  const keys = await writeStanding(tx, sportId, seasonId, subject, after);
  await rerank(tx, sportId, seasonId, rule, keys.map((key) => ({ key, subject: subject.kind })));
  const positionAfter = await globalPosition(tx, sportId, seasonId, subject);
  return { before, after, positionAfter };
}

export async function adjustRanking(
  tx: Tx,
  input: { sportId: string; seasonId: string; subject: Subject; pointsDelta: number; reason: string; actorId: string; ip?: string },
): Promise<EngineOutcome> {
  await openSeason(tx, input.seasonId);
  const ruled = await activeRule(tx, input.sportId);
  if (!ruled) throw conflict('NO_RANKING_RULE', 'This sport has no ranking rule.');
  await lockTable(tx, input.sportId, input.seasonId);

  const { before, after, positionAfter } = await shiftPoints(tx, input.sportId, input.seasonId, ruled.rule, input.subject, input.pointsDelta);
  const history = await tx.rankingHistory.create({
    data: {
      sportId: input.sportId,
      seasonId: input.seasonId,
      ...subjectWhere(input.subject),
      pointsBefore: before.points,
      pointsAfter: after.points,
      positionBefore: before.position,
      positionAfter,
      reason: input.reason,
      actorId: input.actorId,
    },
  });
  await writeAudit(tx, {
    actorId: input.actorId,
    ip: input.ip,
    action: 'ranking.adjust',
    entity: 'RankingHistory',
    entityId: history.id,
    before: { points: before.points, position: before.position },
    after: { points: after.points, position: positionAfter, reason: input.reason, ...subjectWhere(input.subject) },
  });
  return {
    applied: true,
    sportId: input.sportId,
    seasonId: input.seasonId,
    changes: [{ subject: input.subject, pointsBefore: before.points, pointsAfter: after.points, positionBefore: before.position, positionAfter }],
  };
}

/**
 * Starts a subject's season at the given points (season carryover). Writes the starting row and
 * its `carryover:<fromSeasonId>` history row.
 */
export async function seedStanding(
  tx: Tx,
  input: { sportId: string; seasonId: string; subject: Subject; points: number; established: boolean; fromSeasonId: string; actorId?: string | null; at?: Date },
) {
  const standing: Standing = {
    points: input.points,
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    streak: 0,
    scoreFor: 0,
    scoreAgainst: 0,
    established: input.established,
    position: null,
  };
  const keys = await writeStanding(tx, input.sportId, input.seasonId, input.subject, standing);
  await tx.rankingHistory.create({
    data: {
      sportId: input.sportId,
      seasonId: input.seasonId,
      ...subjectWhere(input.subject),
      pointsBefore: input.points,
      pointsAfter: input.points,
      reason: carryoverReason(input.fromSeasonId),
      actorId: input.actorId ?? null,
      ...(input.at ? { createdAt: input.at } : {}),
    },
  });
  return keys;
}

const subjectOf = (row: { playerId: string | null; teamId: string | null }): Subject =>
  row.playerId ? { kind: 'player', id: row.playerId } : { kind: 'team', id: row.teamId! };

/**
 * Rebuilds a sport's rankings for one season from scratch: carryover starting points, then every
 * approved result and manual adjustment in time order. Used after a rule change or a corrected
 * result. Applying results one by one and recomputing must give identical tables.
 */
export async function recomputeSeason(tx: Tx, input: { sportId: string; seasonId: string; actorId: string | null; reason: string; ip?: string }) {
  const season = await openSeason(tx, input.seasonId);
  const ruled = await activeRule(tx, input.sportId);
  if (!ruled) throw conflict('NO_RANKING_RULE', 'This sport has no ranking rule.');
  const { rule } = ruled;
  await lockTable(tx, input.sportId, input.seasonId);

  const scope = { sportId: input.sportId, seasonId: input.seasonId };
  const kept = await tx.rankingHistory.findMany({ where: { ...scope, matchId: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  const carryovers = kept.filter((h) => h.reason.startsWith(CARRYOVER_PREFIX));
  const adjustments = kept.filter((h) => !h.reason.startsWith(CARRYOVER_PREFIX));
  const appliedMatchIds = (await tx.rankingHistory.findMany({ where: { ...scope, matchId: { not: null } }, select: { matchId: true }, distinct: ['matchId'] }))
    .map((h) => h.matchId!);
  const rowsBefore = await tx.ranking.count({ where: { ...scope, scope: 'GLOBAL' } });

  await tx.rankingHistory.deleteMany({ where: { ...scope, matchId: { not: null } } });
  await tx.ranking.deleteMany({ where: scope });

  for (const c of carryovers) {
    const subject = subjectOf(c);
    await writeStanding(tx, input.sportId, input.seasonId, subject, {
      points: c.pointsAfter,
      matches: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      streak: 0,
      scoreFor: 0,
      scoreAgainst: 0,
      established: await establishedElsewhere(tx, input.sportId, input.seasonId, subject),
      position: null,
    });
  }
  await refreshAllPositions(tx, input.sportId, input.seasonId, rule.method);

  // Results that count towards this season: already applied here, tagged with it, or dated in it.
  const candidates = await tx.matchResult.findMany({
    where: {
      status: 'APPROVED',
      match: {
        sportId: input.sportId,
        OR: [
          { id: { in: appliedMatchIds } },
          { seasonId: input.seasonId },
          { seasonId: null, endedAt: { gte: season.startsAt, lte: season.endsAt } },
        ],
      },
    },
    include: { match: { select: { seasonId: true, endedAt: true, scheduledAt: true } } },
  });
  const results: { id: string; at: Date }[] = [];
  for (const r of candidates) {
    const s = await seasonForMatch(tx, r.match);
    if (s?.id === input.seasonId) results.push({ id: r.id, at: r.approvedAt ?? r.match.endedAt ?? r.createdAt });
  }
  results.sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));

  // Merge results and adjustments in time order; a result goes first on an equal timestamp.
  let ai = 0;
  const replayAdjustmentsUntil = async (until: Date | null) => {
    while (ai < adjustments.length && (until === null || adjustments[ai].createdAt < until)) {
      const a = adjustments[ai++];
      const delta = a.pointsAfter - a.pointsBefore;
      const { before, after, positionAfter } = await shiftPoints(tx, input.sportId, input.seasonId, rule, subjectOf(a), delta);
      await tx.rankingHistory.update({
        where: { id: a.id },
        data: { pointsBefore: before.points, pointsAfter: after.points, positionBefore: before.position, positionAfter },
      });
    }
  };
  for (const r of results) {
    await replayAdjustmentsUntil(r.at);
    await applyResult(tx, r.id, { lockHeld: true });
  }
  await replayAdjustmentsUntil(null);

  const rowsAfter = await tx.ranking.count({ where: { ...scope, scope: 'GLOBAL' } });
  await writeAudit(tx, {
    actorId: input.actorId,
    ip: input.ip,
    action: 'ranking.recompute',
    entity: 'Season',
    entityId: input.seasonId,
    before: { rows: rowsBefore },
    after: { rows: rowsAfter, results: results.length, adjustments: adjustments.length, reason: input.reason, sportId: input.sportId },
  });
  return { results: results.length, adjustments: adjustments.length, rows: rowsAfter };
}

/**
 * Brings a subject's scope rows in line with where they are now (after a player changes city or
 * privacy, or a team moves): copies their global standing into any missing scope and re-ranks
 * every table of the affected sports in the active season.
 */
export async function syncSubjectScopes(tx: Tx, subject: Subject) {
  const season = await tx.season.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
  if (!season) return;
  const globals = await tx.ranking.findMany({ where: { seasonId: season.id, ...GLOBAL, ...subjectWhere(subject) } });
  for (const g of globals) {
    const ruled = await activeRule(tx, g.sportId);
    if (!ruled) continue;
    await lockTable(tx, g.sportId, season.id);
    await writeStanding(tx, g.sportId, season.id, subject, g);
    await refreshAllPositions(tx, g.sportId, season.id, ruled.rule.method);
  }
}
