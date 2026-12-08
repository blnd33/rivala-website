import { describe, expect, it } from 'vitest';
import { eloExpected, eloUpdate, rankStandings } from '../src/modules/rankings/elo';

describe('elo', () => {
  it('gives equal ratings an even expectation', () => {
    expect(eloExpected(1200, 1200)).toBeCloseTo(0.5);
  });

  it('gives a 400-point favourite about 91% expectation', () => {
    expect(eloExpected(1600, 1200)).toBeCloseTo(0.909, 3);
  });

  it('moves equal players by k/2 in opposite directions', () => {
    expect(eloUpdate({ home: 1200, away: 1200, homeWon: true, k: 32 })).toMatchObject({ home: 1216, away: 1184 });
  });

  it('rewards an upset more than an expected win', () => {
    const upset = eloUpdate({ home: 1100, away: 1400, homeWon: true, k: 32 });
    const expected = eloUpdate({ home: 1400, away: 1100, homeWon: true, k: 32 });
    expect(upset.home - 1100).toBeGreaterThan(expected.home - 1400);
  });

  it('uses the team average for doubles and moves every partner by the same delta', () => {
    const r = eloUpdate({ home: [1300, 1100], away: [1200, 1200], homeWon: false, k: 32 });
    expect(r.homeDelta).toBe(-16);
    expect(r.awayDelta).toBe(16);
  });
});

describe('rankStandings', () => {
  it('orders by points and gives ties the same position', () => {
    expect(rankStandings([{ id: 'a', points: 10 }, { id: 'b', points: 30 }, { id: 'c', points: 10 }])).toEqual([
      { id: 'b', points: 30, position: 1 },
      { id: 'a', points: 10, position: 2 },
      { id: 'c', points: 10, position: 2 },
    ]);
  });
});
