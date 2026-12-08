/** Elo rating math shared by the ranking engine and the demo seed. */

export function eloExpected(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / 400));
}

const avg = (r: number | number[]) => (Array.isArray(r) ? r.reduce((a, b) => a + b, 0) / r.length : r);

/**
 * Rates one match. For doubles pass each side's ratings as an array: the side's
 * average decides the expectation and every partner moves by the same delta.
 */
export function eloUpdate(input: { home: number | number[]; away: number | number[]; homeWon: boolean; k: number }) {
  const home = avg(input.home);
  const away = avg(input.away);
  const homeDelta = Math.round(input.k * ((input.homeWon ? 1 : 0) - eloExpected(home, away)));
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
