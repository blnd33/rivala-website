/** The rankings page's URL state. Every control rewrites only its own keys and keeps the rest. */
export type RankingsQuery = {
  sport: string;
  season?: string;
  scope?: 'GLOBAL' | 'COUNTRY' | 'CITY';
  ref?: string;
  subject?: 'player' | 'team';
  tab?: 'provisional';
  page?: number;
};

export function rankingsHref(current: RankingsQuery, patch: Partial<RankingsQuery>) {
  const next: RankingsQuery = { ...current, ...patch };
  // A new scope or table starts from page 1.
  if (!('page' in patch)) delete next.page;
  if (next.scope === 'GLOBAL') {
    delete next.scope;
    delete next.ref;
  }
  const qs = new URLSearchParams();
  for (const key of ['sport', 'season', 'scope', 'ref', 'subject', 'tab', 'page'] as const) {
    const v = next[key];
    if (v !== undefined && v !== '' && !(key === 'page' && v === 1)) qs.set(key, String(v));
  }
  return `/rankings?${qs}`;
}
