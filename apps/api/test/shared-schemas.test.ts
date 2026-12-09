import { describe, expect, it } from 'vitest';
import {
  buildRegistrationDetailsSchema,
  parseRankingParameters,
  rankingAdjustmentSchema,
  readPrivacy,
  seasonInputSchema,
  sportInputSchema,
} from '@rivala/shared';
import { SPORTS } from '../prisma/seed/catalog';

describe('ranking parameter schemas', () => {
  it.each(SPORTS.map((s) => [s.slug, s.ranking] as const))('accepts the catalog rule for %s', (_slug, rule) => {
    const parsed = parseRankingParameters(rule.method, rule.parameters);
    expect(parsed.success).toBe(true);
  });

  it('rejects the CUSTOM method', () => {
    expect(parseRankingParameters('CUSTOM', {}).success).toBe(false);
  });

  it('rejects an ELO rule without a k-factor', () => {
    expect(parseRankingParameters('ELO', { initial: 1200 }).success).toBe(false);
  });

  it('rejects unknown parameters so typos cannot be saved', () => {
    expect(parseRankingParameters('ELO', { initial: 1200, kFactor: 32, kfactor: 16 }).success).toBe(false);
  });

  it('is enforced by the sport editor schema', () => {
    const base = { name: 'Chess', slug: 'chess', type: 'INDIVIDUAL', teamSize: 1, icon: 'chess' };
    expect(sportInputSchema.safeParse({ ...base, ranking: { method: 'ELO', parameters: { kFactor: 20 } } }).success).toBe(true);
    const bad = sportInputSchema.safeParse({ ...base, ranking: { method: 'SEASONAL', parameters: { win: 3 } } });
    expect(bad.success).toBe(false);
    expect(sportInputSchema.safeParse({ ...base, ranking: { method: 'CUSTOM', parameters: {} } }).success).toBe(false);
  });
});

describe('registration details schema', () => {
  const fields = [
    { key: 'position', label: 'Position', type: 'SELECT' as const, options: ['Goalkeeper', 'Defender'], required: true },
    { key: 'highestBreak', label: 'Highest break', type: 'NUMBER' as const, options: [], required: false },
    { key: 'club', label: 'Club', type: 'TEXT' as const, options: [], required: false },
  ];
  const schema = buildRegistrationDetailsSchema(fields);

  it('accepts valid answers and drops unknown keys', () => {
    expect(schema.parse({ position: 'Defender', highestBreak: '87', club: ' Zakho ', extra: 'x' })).toEqual({
      position: 'Defender',
      highestBreak: 87,
      club: 'Zakho',
    });
  });

  it('rejects a SELECT value that is not an option', () => {
    expect(schema.safeParse({ position: 'Striker' }).success).toBe(false);
  });

  it('rejects a missing required field', () => {
    const r = schema.safeParse({ club: 'Zakho' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(['position']);
  });

  it('treats an empty optional answer as not given', () => {
    expect(schema.parse({ position: 'Goalkeeper', highestBreak: '' })).toEqual({ position: 'Goalkeeper' });
  });

  it('rejects a NUMBER field that is not a number', () => {
    expect(schema.safeParse({ position: 'Goalkeeper', highestBreak: 'lots' }).success).toBe(false);
  });
});

describe('other schemas', () => {
  it('fills privacy defaults for missing or malformed values', () => {
    expect(readPrivacy(null)).toEqual({ showAge: false, showCity: true, showFollowers: true });
    expect(readPrivacy({ showAge: true })).toEqual({ showAge: true, showCity: true, showFollowers: true });
    expect(readPrivacy('nope')).toEqual({ showAge: false, showCity: true, showFollowers: true });
  });

  it('requires a reason and one subject for ranking adjustments', () => {
    const ids = { sportId: crypto.randomUUID(), seasonId: crypto.randomUUID() };
    expect(rankingAdjustmentSchema.safeParse({ ...ids, playerId: crypto.randomUUID(), pointsDelta: 10, reason: 'short' }).success).toBe(false);
    expect(rankingAdjustmentSchema.safeParse({ ...ids, pointsDelta: 10, reason: 'Fair play award from league' }).success).toBe(false);
    expect(rankingAdjustmentSchema.safeParse({ ...ids, playerId: crypto.randomUUID(), pointsDelta: 0, reason: 'Fair play award from league' }).success).toBe(false);
    expect(rankingAdjustmentSchema.safeParse({ ...ids, playerId: crypto.randomUUID(), pointsDelta: 10, reason: 'Fair play award from league' }).success).toBe(true);
  });

  it('requires a season to end after it starts', () => {
    expect(seasonInputSchema.safeParse({ name: 'S1', slug: 's1', startsAt: '2027-02-01', endsAt: '2027-01-01' }).success).toBe(false);
  });
});
