/** Elo rating math shared by the ranking engine and the demo seed. */

export function eloExpected(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / 400));
}

export const average = (r: number | number[]) => (Array.isArray(r) ? r.reduce((a, b) => a + b, 0) / r.length : r);

/**
 * Rates one match. `score` is the home side's result: 1 win, 0.5 draw, 0 loss.
 * For doubles pass each side's ratings as an array: the side's average decides the
 * expectation and every partner moves by the same delta.
 */
export function eloUpdate(input: { home: number | number[]; away: number | number[]; score: 1 | 0.5 | 0; k: number }) {
  const home = average(input.home);
  const away = average(input.away);
  const homeDelta = Math.round(input.k * (input.score - eloExpected(home, away)));
  return { home: Math.round(home + homeDelta), away: Math.round(away - homeDelta), homeDelta, awayDelta: -homeDelta };
}

/** Sorts by points (desc) and assigns competition-style positions (1, 2, 2, 4). */
export function rankStandings<T extends { points: number }>(rows: T[]): (T & { position: number })[] {
  const sorted = [...rows].sort((a, b) => b.points - a.points);
  return sorted.map((row, i) => ({
    ...row,
    position: i > 0 && sorted[i - 1].points === row.points ? sorted.findIndex((r) => r.points === row.points) + 1 : i + 1,
  }));
}
