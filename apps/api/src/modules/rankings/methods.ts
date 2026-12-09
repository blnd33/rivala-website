import {
  parseRankingParameters,
  type EloParams,
  type PerformanceParams,
  type RankingMethodKey,
  type SeasonalParams,
  type TournamentPointsParams,
} from '@rivala/shared';
import { badRequest } from '../../lib/errors';
import { average, eloExpected } from './elo';

/**
 * Pure ranking calculators: given each side's current state and the result, how many
 * points each subject gains or loses. No database access here, so every rule is unit-tested.
 */

export type Result = 'W' | 'D' | 'L';

export interface SubjectState {
  id: string;
  points: number;
  established: boolean;
}

export interface Outcome {
  winnerSide: 'HOME' | 'AWAY' | null;
  homeScore: number;
  awayScore: number;
}

export interface SideChange {
  result: Result;
  scoreFor: number;
  scoreAgainst: number;
  /** Points change per subject id. */
  deltas: Map<string, number>;
}

export interface Calculation {
  home: SideChange;
  away: SideChange;
}

export type Rule =
  | { method: 'ELO'; params: EloParams }
  | { method: 'PERFORMANCE'; params: PerformanceParams }
  | { method: 'SEASONAL'; params: SeasonalParams }
  | { method: 'TOURNAMENT_POINTS'; params: TournamentPointsParams };

/** Validates a stored rule. A rule the engine cannot run is a configuration error, never a silent skip. */
export function readRule(method: string, parameters: unknown): Rule {
  if (method === 'CUSTOM') throw badRequest('METHOD_UNAVAILABLE', 'The custom ranking method is not available yet.');
  const parsed = parseRankingParameters(method as RankingMethodKey, parameters);
  if (!parsed.success) throw badRequest('INVALID_RANKING_RULE', `The ${method} ranking rule has invalid parameters.`, parsed.error.issues);
  return { method, params: parsed.data } as Rule;
}

/** Points a subject starts a season with when nothing carries over. */
export function initialPoints(rule: Rule): number {
  return rule.method === 'SEASONAL' ? 0 : rule.params.initial;
}

function homeScoreOf(outcome: Outcome): 1 | 0.5 | 0 {
  return outcome.winnerSide === 'HOME' ? 1 : outcome.winnerSide === 'AWAY' ? 0 : 0.5;
}

const resultOf = (s: number): Result => (s === 1 ? 'W' : s === 0 ? 'L' : 'D');

function margin(outcome: Outcome) {
  return Math.abs(outcome.homeScore - outcome.awayScore);
}

/** Elo change for one subject: its own k (provisional or not) against the side averages. */
function eloDelta(subject: SubjectState, own: SubjectState[], other: SubjectState[], score: number, params: EloParams | PerformanceParams) {
  const k = !subject.established && params.provisionalKFactor ? params.provisionalKFactor : params.kFactor;
  return k * (score - eloExpected(average(own.map((s) => s.points)), average(other.map((s) => s.points))));
}

function seasonalPoints(params: SeasonalParams, result: Result, own: number, other: number): number {
  if ('win' in params) return result === 'W' ? params.win : result === 'D' ? params.draw : params.loss;
  // Set-based (volleyball): 3-0 / 3-1 earn win30, 3-2 earns win32; the loser of 2-3 earns loss23.
  if (result === 'W') return other >= 2 ? params.win32 : params.win30;
  if (result === 'L') return own >= 2 ? params.loss23 : params.loss03;
  return 0;
}

export function calculate(rule: Rule, home: SubjectState[], away: SubjectState[], outcome: Outcome): Calculation {
  const s = homeScoreOf(outcome);
  const sides = [
    { subjects: home, other: away, score: s, own: outcome.homeScore, against: outcome.awayScore },
    { subjects: away, other: home, score: 1 - s, own: outcome.awayScore, against: outcome.homeScore },
  ] as const;

  const [h, a] = sides.map((side) => {
    const result = resultOf(side.score);
    const deltas = new Map<string, number>();
    for (const subject of side.subjects) {
      let delta: number;
      switch (rule.method) {
        case 'ELO': {
          delta = eloDelta(subject, side.subjects, side.other, side.score, rule.params);
          const bonus = rule.params.frameMarginBonus;
          if (bonus && result !== 'D') {
            const extra = bonus * Math.min(Math.max(margin(outcome) - 1, 0), 3);
            delta += result === 'W' ? extra : -extra;
          }
          break;
        }
        case 'PERFORMANCE': {
          const m = Math.max(margin(outcome), 1);
          delta = eloDelta(subject, side.subjects, side.other, side.score, rule.params) * (1 + rule.params.rackMarginWeight * (m - 1));
          break;
        }
        case 'SEASONAL':
          delta = seasonalPoints(rule.params, result, side.own, side.against);
          break;
        case 'TOURNAMENT_POINTS': {
          const raw = result === 'W' ? rule.params.perWin : result === 'L' ? rule.params.perLoss : 0;
          // Points never drop below zero.
          delta = Math.max(raw, -subject.points);
          break;
        }
      }
      deltas.set(subject.id, Math.round(delta));
    }
    return { result, scoreFor: side.own, scoreAgainst: side.against, deltas };
  });
  return { home: h, away: a };
}

export type Placement = 'champion' | 'runnerUp' | 'semiFinal';

/** Bonus points for a tournament placement. Phase 3 calls this when a tournament completes. */
export function placementBonus(rule: Rule, placement: Placement): number {
  if (rule.method === 'SEASONAL') return 'win' in rule.params ? (rule.params.tournamentBonus?.[placement] ?? 0) : 0;
  if (rule.method === 'TOURNAMENT_POINTS') return rule.params[placement] ?? 0;
  return 0;
}

export interface StandingRow {
  id: string;
  points: number;
  wins: number;
  scoreFor: number;
  scoreAgainst: number;
  provisional: boolean;
}

/**
 * Orders a table the way the database does (see positions.ts): points first; SEASONAL breaks
 * ties on score difference, score for, then wins. Full ties share a position (1, 2, 2, 4).
 * Provisional rows come last without a position.
 */
export function orderStandings<T extends StandingRow>(method: Rule['method'], rows: T[]): (T & { position: number | null })[] {
  const keys = (r: StandingRow) => (method === 'SEASONAL' ? [r.points, r.scoreFor - r.scoreAgainst, r.scoreFor, r.wins] : [r.points]);
  const cmp = (x: StandingRow, y: StandingRow) => {
    const a = keys(x);
    const b = keys(y);
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
    return 0;
  };
  const ranked = rows.filter((r) => !r.provisional).sort(cmp);
  const out: (T & { position: number | null })[] = [];
  ranked.forEach((row, i) => {
    const prev = out[i - 1];
    const position = prev && cmp(ranked[i - 1], row) === 0 ? prev.position : i + 1;
    out.push({ ...row, position });
  });
  for (const row of rows.filter((r) => r.provisional).sort(cmp)) out.push({ ...row, position: null });
  return out;
}
