import type { Tx } from '../../db';

export type Subject = { kind: 'player'; id: string } | { kind: 'team'; id: string };
export type ScopeKey = { scope: 'GLOBAL' | 'COUNTRY' | 'CITY'; scopeRef: string };

export const GLOBAL: ScopeKey = { scope: 'GLOBAL', scopeRef: 'global' };

/** The column a subject is stored under in Ranking and RankingHistory. */
export const subjectWhere = (s: Subject) => (s.kind === 'player' ? { playerId: s.id } : { teamId: s.id });

/**
 * Every scope a subject is ranked in right now: always global, plus its country and city.
 * A player's place comes from their profile; a team's from the team. The country is the
 * city's country when a city is set.
 */
export async function scopesFor(tx: Tx, subject: Subject): Promise<ScopeKey[]> {
  let cityId: string | null = null;
  let countryId: string | null = null;
  if (subject.kind === 'player') {
    const p = await tx.player.findUnique({
      where: { id: subject.id },
      select: { user: { select: { profile: { select: { cityId: true, countryId: true, city: { select: { countryId: true } } } } } } },
    });
    const profile = p?.user?.profile;
    cityId = profile?.cityId ?? null;
    countryId = profile?.city?.countryId ?? profile?.countryId ?? null;
  } else {
    const t = await tx.team.findUnique({ where: { id: subject.id }, select: { cityId: true, countryId: true, city: { select: { countryId: true } } } });
    cityId = t?.cityId ?? null;
    countryId = t?.city?.countryId ?? t?.countryId ?? null;
  }
  const out: ScopeKey[] = [GLOBAL];
  if (countryId) out.push({ scope: 'COUNTRY', scopeRef: countryId });
  if (cityId) out.push({ scope: 'CITY', scopeRef: cityId });
  return out;
}
