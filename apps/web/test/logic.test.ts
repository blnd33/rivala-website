import { describe, expect, it } from 'vitest';
import { resolveRange } from '@/components/admin/date-range';
import {
  errorUnder,
  formatEvents,
  formatFields,
  formatJson,
  formatStats,
  parseEvents,
  parseFields,
  parseJsonObject,
  parseStats,
} from '@/components/admin/sport-form-text';
import { safeNext } from '@/lib/safe-next';
import { navItems } from '@/lib/site';

describe('safeNext', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/admin/users?page=2')).toBe('/admin/users?page=2');
  });
  it.each([null, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'admin'])('sends %j home', (next) => {
    expect(safeNext(next)).toBe('/');
  });
});

describe('navItems', () => {
  it('links unbuilt modules to their homepage section and hides the store', () => {
    expect(navItems({})).toEqual([
      { key: 'home', href: '/' },
      { key: 'rankings', href: '/#rankings' },
      { key: 'matches', href: '/#live' },
      { key: 'tournaments', href: '/#tournaments' },
      { key: 'venues', href: '/#venues' },
      { key: 'news', href: '/#news' },
    ]);
  });
  it('links a module to its own page once its flag is on', () => {
    const items = navItems({ 'module.rankings': true, 'module.store': true });
    expect(items).toContainEqual({ key: 'rankings', href: '/rankings' });
    expect(items).toContainEqual({ key: 'store', href: '/store' });
  });
});

describe('dashboard period', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  const DAY = 86400000;

  it('defaults to the last 30 days', () => {
    const r = resolveRange({}, now);
    expect(r).toMatchObject({ preset: '30d', error: null, custom: null, phrase: 'in the last 30 days' });
    expect(Math.round((r.to.getTime() - r.from.getTime()) / DAY)).toBe(29);
  });

  it('uses a preset', () => {
    expect(resolveRange({ range: '365d' }, now)).toMatchObject({ preset: '365d', phrase: 'in the last 12 months' });
    expect(resolveRange({ range: 'bogus' }, now).preset).toBe('30d');
  });

  it('uses a valid custom period over a preset', () => {
    const r = resolveRange({ range: '7d', from: '2026-11-01', to: '2026-11-30' }, now);
    expect(r).toMatchObject({ preset: null, custom: { from: '2026-11-01', to: '2026-11-30' }, error: null });
    expect(r.from.getDate()).toBe(1);
    expect(r.to.getDate()).toBe(30);
  });

  it.each([
    [{ from: '2026-11-30', to: '2026-11-01' }, 'The start date must be before the end date.'],
    [{ from: '2026-11-01' }, 'Choose both a start and an end date.'],
    [{ from: '2020-01-01', to: '2026-01-01' }, 'Choose a period of two years or less.'],
    [{ from: 'yesterday', to: '2026-01-01' }, 'Choose both a start and an end date.'],
  ])('falls back to the default with a reason for %j', (sp, error) => {
    expect(resolveRange(sp, now)).toMatchObject({ preset: '30d', error });
  });
});

describe('sports editor text fields', () => {
  it('round-trips stats and match events', () => {
    const stats = [{ key: 'goals', label: 'Goals' }, { key: 'distance', label: 'Distance', unit: 'km' }];
    expect(parseStats(formatStats(stats))).toEqual(stats);
    const events = [{ key: 'goal', label: 'Goal' }, { key: 'yellow_card', label: 'Yellow card' }];
    expect(parseEvents(formatEvents(events))).toEqual(events);
  });

  it('round-trips registration questions of every type', () => {
    const fields = [
      { key: 'hand', label: 'Playing hand', type: 'SELECT' as const, options: ['Left', 'Right'], required: true },
      { key: 'club', label: 'Home club', type: 'TEXT' as const, options: [], required: false },
      { key: 'age', label: 'Years playing', type: 'NUMBER' as const, options: [], required: true },
    ];
    expect(formatFields(fields)).toBe('hand | Playing hand | SELECT | Left, Right | required\nclub | Home club | TEXT\nage | Years playing | NUMBER | required');
    expect(parseFields(formatFields(fields))).toEqual(fields);
  });

  it('is forgiving about spacing, blank lines, case and missing labels', () => {
    expect(parseFields('  side|Court side|select|Left ,Right,  \n\n note ')).toEqual([
      { key: 'side', label: 'Court side', type: 'SELECT', options: ['Left', 'Right'], required: false },
      { key: 'note', label: 'note', type: 'TEXT', options: [], required: false },
    ]);
  });

  it('accepts JSON objects only, with readable errors', () => {
    expect(parseJsonObject('')).toEqual({});
    expect(parseJsonObject('{"unit":"sets"}')).toEqual({ unit: 'sets' });
    expect(() => parseJsonObject('{unit: sets}')).toThrow('not valid JSON');
    expect(() => parseJsonObject('[1,2]')).toThrow('JSON object');
    expect(formatJson({})).toBe('');
    expect(formatJson({ a: 1 })).toBe('{\n  "a": 1\n}');
  });

  it('finds API errors under a field path', () => {
    const errors = { 'registrationFields.0.options': 'Too short', name: 'Required' };
    expect(errorUnder(errors, 'registrationFields')).toBe('Too short');
    expect(errorUnder(errors, 'eventTypes')).toBeUndefined();
    expect(errorUnder(errors, 'name')).toBe('Required');
  });
});
