import { describe, expect, it } from 'vitest';
import { calculate, orderStandings, placementBonus, readRule, type SubjectState } from '../src/modules/rankings/methods';
import { eloUpdate } from '../src/modules/rankings/elo';

const s = (id: string, points: number, established = true): SubjectState => ({ id, points, established });
const win = { winnerSide: 'HOME' as const, homeScore: 1, awayScore: 0 };
const draw = { winnerSide: null, homeScore: 1, awayScore: 1 };

const elo = readRule('ELO', { initial: 1200, kFactor: 32, provisionalKFactor: 48 });

describe('ELO', () => {
  it('moves equal established players by +16 / -16 with k 32', () => {
    const r = calculate(elo, [s('a', 1200)], [s('b', 1200)], win);
    expect(r.home.deltas.get('a')).toBe(16);
    expect(r.away.deltas.get('b')).toBe(-16);
    expect(r.home.result).toBe('W');
    expect(r.away.result).toBe('L');
  });

  it('gives nothing for a draw between equals', () => {
    const r = calculate(elo, [s('a', 1200)], [s('b', 1200)], draw);
    expect(r.home.deltas.get('a')).toBe(0);
    expect(r.home.result).toBe('D');
  });

  it('rewards a draw against a stronger opponent', () => {
    const r = calculate(elo, [s('a', 1100)], [s('b', 1400)], draw);
    expect(r.home.deltas.get('a')).toBeGreaterThan(0);
    expect(r.away.deltas.get('b')).toBeLessThan(0);
  });

  it('uses the provisional k-factor until a subject is established', () => {
    const r = calculate(elo, [s('a', 1200, false)], [s('b', 1200, true)], win);
    expect(r.home.deltas.get('a')).toBe(24);
    expect(r.away.deltas.get('b')).toBe(-16);
  });

  it('moves doubles partners by the same delta from the side average', () => {
    const padel = readRule('ELO', { initial: 1200, kFactor: 32, doubles: 'team-average' });
    const r = calculate(padel, [s('a', 1300), s('b', 1100)], [s('c', 1200), s('d', 1200)], { winnerSide: 'AWAY', homeScore: 0, awayScore: 2 });
    expect(r.home.deltas.get('a')).toBe(-16);
    expect(r.home.deltas.get('b')).toBe(-16);
    expect(r.away.deltas.get('c')).toBe(16);
  });

  it('adds the snooker frame margin bonus to the winner and takes it from the loser', () => {
    const snooker = readRule('ELO', { initial: 1200, kFactor: 24, frameMarginBonus: 2 });
    const r = calculate(snooker, [s('a', 1200)], [s('b', 1200)], { winnerSide: 'HOME', homeScore: 5, awayScore: 1 });
    // elo 12 + bonus 2 × min(4 − 1, 3) = 6
    expect(r.home.deltas.get('a')).toBe(18);
    expect(r.away.deltas.get('b')).toBe(-18);
  });

  it('caps the frame margin bonus at three frames', () => {
    const snooker = readRule('ELO', { initial: 1200, kFactor: 24, frameMarginBonus: 2 });
    const r = calculate(snooker, [s('a', 1200)], [s('b', 1200)], { winnerSide: 'HOME', homeScore: 9, awayScore: 0 });
    expect(r.home.deltas.get('a')).toBe(18);
  });

  it('agrees with eloUpdate for draws', () => {
    expect(eloUpdate({ home: 1200, away: 1200, score: 0.5, k: 32 }).homeDelta).toBe(0);
  });
});

describe('PERFORMANCE', () => {
  it('multiplies the Elo change by the rack margin weight', () => {
    const tenBall = readRule('PERFORMANCE', { initial: 1200, kFactor: 28, rackMarginWeight: 0.15 });
    const r = calculate(tenBall, [s('a', 1200)], [s('b', 1200)], { winnerSide: 'HOME', homeScore: 7, awayScore: 4 });
    // 14 × (1 + 0.15 × 2) = 18.2 → 18
    expect(r.home.deltas.get('a')).toBe(18);
    expect(r.away.deltas.get('b')).toBe(-18);
  });
});

describe('SEASONAL', () => {
  const football = readRule('SEASONAL', { win: 3, draw: 1, loss: 0 });
  const volleyball = readRule('SEASONAL', { win30: 3, win32: 2, loss23: 1, loss03: 0 });

  it('awards football win / draw / loss points', () => {
    const w = calculate(football, [s('a', 0)], [s('b', 0)], { winnerSide: 'HOME', homeScore: 2, awayScore: 1 });
    expect([w.home.deltas.get('a'), w.away.deltas.get('b')]).toEqual([3, 0]);
    const d = calculate(football, [s('a', 0)], [s('b', 0)], { winnerSide: null, homeScore: 1, awayScore: 1 });
    expect([d.home.deltas.get('a'), d.away.deltas.get('b')]).toEqual([1, 1]);
  });

  it.each([
    [3, 0, 3, 0],
    [3, 1, 3, 0],
    [3, 2, 2, 1],
    [1, 3, 0, 3],
    [2, 3, 1, 2],
  ])('volleyball %i-%i gives home %i and away %i', (hs, as, hp, ap) => {
    const r = calculate(volleyball, [s('a', 0)], [s('b', 0)], { winnerSide: hs > as ? 'HOME' : 'AWAY', homeScore: hs, awayScore: as });
    expect(r.home.deltas.get('a')).toBe(hp);
    expect(r.away.deltas.get('b')).toBe(ap);
  });

  it('records goals for and against from each side', () => {
    const r = calculate(football, [s('a', 0)], [s('b', 0)], { winnerSide: 'HOME', homeScore: 4, awayScore: 2 });
    expect([r.home.scoreFor, r.home.scoreAgainst, r.away.scoreFor, r.away.scoreAgainst]).toEqual([4, 2, 2, 4]);
  });
});

describe('TOURNAMENT_POINTS', () => {
  const esports = readRule('TOURNAMENT_POINTS', { initial: 1000, perWin: 25, perLoss: -15, champion: 150, runnerUp: 90 });

  it('adds perWin and perLoss', () => {
    const r = calculate(esports, [s('a', 1000)], [s('b', 1000)], win);
    expect([r.home.deltas.get('a'), r.away.deltas.get('b')]).toEqual([25, -15]);
  });

  it('never takes points below zero', () => {
    const r = calculate(esports, [s('a', 10)], [s('b', 10)], { winnerSide: 'AWAY', homeScore: 0, awayScore: 1 });
    expect(r.home.deltas.get('a')).toBe(-10);
  });

  it('gives placement bonuses from the rule', () => {
    expect(placementBonus(esports, 'champion')).toBe(150);
    expect(placementBonus(esports, 'semiFinal')).toBe(0);
    expect(placementBonus(readRule('SEASONAL', { win: 3, draw: 1, loss: 0, tournamentBonus: { champion: 10 } }), 'champion')).toBe(10);
  });
});

describe('readRule', () => {
  it('refuses CUSTOM with METHOD_UNAVAILABLE', () => {
    expect(() => readRule('CUSTOM', {})).toThrow(expect.objectContaining({ code: 'METHOD_UNAVAILABLE' }));
  });

  it('refuses broken parameters', () => {
    expect(() => readRule('ELO', { initial: 1200 })).toThrow(expect.objectContaining({ code: 'INVALID_RANKING_RULE' }));
  });
});

describe('orderStandings', () => {
  const row = (id: string, points: number, extra: Partial<{ wins: number; scoreFor: number; scoreAgainst: number; provisional: boolean }> = {}) => ({
    id, points, wins: 0, scoreFor: 0, scoreAgainst: 0, provisional: false, ...extra,
  });

  it('breaks SEASONAL ties on score difference', () => {
    const out = orderStandings('SEASONAL', [row('a', 9, { scoreFor: 5, scoreAgainst: 4 }), row('b', 9, { scoreFor: 6, scoreAgainst: 2 })]);
    expect(out.map((r) => [r.id, r.position])).toEqual([['b', 1], ['a', 2]]);
  });

  it('shares positions on a full tie (1, 2, 2, 4)', () => {
    const out = orderStandings('ELO', [row('a', 1300), row('b', 1250), row('c', 1250), row('d', 1200)]);
    expect(out.map((r) => r.position)).toEqual([1, 2, 2, 4]);
  });

  it('lists provisional rows last without a position', () => {
    const out = orderStandings('ELO', [row('a', 1500, { provisional: true }), row('b', 1200)]);
    expect(out.map((r) => [r.id, r.position])).toEqual([['b', 1], ['a', null]]);
  });
});
