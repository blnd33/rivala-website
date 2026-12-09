import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import type { RankingRowDto } from '@rivala/shared';
import { RankingsTable } from '@/components/rankings/rankings-table';
import { rankingsHref } from '@/components/rankings/query';
import { ScopeSwitch } from '@/components/rankings/scope-switch';
import { renderWithIntl } from './render';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}));
const live = vi.hoisted(() => ({
  channel: null as string | null,
  onEvent: (_: unknown) => {},
}));
vi.mock('@/lib/live', () => ({
  useLiveChannel: (channel: string, onEvent: (p: unknown) => void) => {
    live.channel = channel;
    live.onEvent = onEvent;
  },
}));

function row(position: number | null, previousPosition: number | null, name: string, extra: Partial<RankingRowDto> = {}): RankingRowDto {
  return {
    position,
    previousPosition,
    points: 1200,
    matches: 10,
    wins: 6,
    draws: 1,
    losses: 3,
    streak: 2,
    provisional: position === null,
    player: {
      id: name,
      rivalaId: `RVL-${name}`,
      handle: name.toLowerCase(),
      fullName: name,
      avatarUrl: null,
      city: 'Erbil',
    },
    ...extra,
  };
}

const links = { players: true, teams: true };

describe('RankingsTable', () => {
  it('points the movement arrow by previousPosition', () => {
    renderWithIntl(
      <RankingsTable
        rows={[row(1, 3, 'Aram'), row(2, 1, 'Shilan'), row(3, 3, 'Naz'), row(4, null, 'Darbaz')]}
        sport="padel"
        provisional={false}
        links={links}
      />,
    );
    const rows = screen.getAllByTestId('ranking-row');
    expect(within(rows[0]).getByRole('img', { name: 'Up 2' })).toBeTruthy();
    expect(within(rows[1]).getByRole('img', { name: 'Down 1' })).toBeTruthy();
    expect(within(rows[2]).getByRole('img', { name: 'No change' })).toBeTruthy();
    expect(within(rows[3]).getByText('New')).toBeTruthy();
    // Gold for the podium only.
    expect(within(rows[2]).getByTestId('position').className).toContain('text-gold');
    expect(within(rows[3]).getByTestId('position').className).not.toContain('text-gold');
  });

  it('shows no positions on the provisional tab', () => {
    renderWithIntl(<RankingsTable rows={[row(null, null, 'Aram'), row(null, null, 'Shilan')]} sport="padel" provisional links={links} />);
    expect(screen.queryAllByTestId('position')).toHaveLength(0);
    expect(screen.getAllByText('Provisional')).toHaveLength(2);
    expect(screen.queryByText('Pos')).toBeNull();
  });

  it('links names only when the module is on', () => {
    const { unmount } = renderWithIntl(<RankingsTable rows={[row(1, 1, 'Aram')]} sport="padel" provisional={false} links={links} />);
    expect(screen.getByRole('link', { name: 'Aram' }).getAttribute('href')).toBe('/players/aram');
    unmount();
    renderWithIntl(<RankingsTable rows={[row(1, 1, 'Aram')]} sport="padel" provisional={false} links={{ players: false, teams: false }} />);
    expect(screen.queryByRole('link', { name: 'Aram' })).toBeNull();
  });

  it('refreshes when its sport channel announces a change', () => {
    refresh.mockClear();
    renderWithIntl(<RankingsTable rows={[row(1, 1, 'Aram')]} sport="snooker" provisional={false} links={links} />);
    expect(live.channel).toBe('ranking:snooker');
    live.onEvent({ kind: 'ranking', sport: 'snooker' });
    expect(refresh).toHaveBeenCalled();
  });
});

describe('scope switch', () => {
  const query = {
    sport: 'padel',
    season: 'season-2026',
    tab: 'provisional' as const,
    page: 3,
  };

  it('keeps sport, season and tab and goes back to page 1', () => {
    renderWithIntl(
      <ScopeSwitch
        query={query}
        countries={[{ value: 'IQ', label: 'Iraq' }]}
        cities={[
          { value: 'erbil', label: 'Erbil' },
          { value: 'duhok', label: 'Duhok' },
        ]}
      />,
    );
    const city = new URL(screen.getByRole('link', { name: 'City' }).getAttribute('href')!, 'http://x');
    expect(Object.fromEntries(city.searchParams)).toEqual({
      sport: 'padel',
      season: 'season-2026',
      scope: 'CITY',
      ref: 'erbil',
      tab: 'provisional',
    });
    const global = new URL(screen.getByRole('link', { name: 'Global' }).getAttribute('href')!, 'http://x');
    expect(Object.fromEntries(global.searchParams)).toEqual({
      sport: 'padel',
      season: 'season-2026',
      tab: 'provisional',
    });
    expect(screen.getByRole('link', { name: 'Global' }).getAttribute('aria-current')).toBe('page');
  });

  it('drops the place when going back to global', () => {
    expect(rankingsHref({ sport: 'padel', scope: 'CITY', ref: 'erbil' }, { scope: 'GLOBAL' })).toBe('/rankings?sport=padel');
    expect(rankingsHref({ sport: 'padel' }, { page: 2 })).toBe('/rankings?sport=padel&page=2');
  });
});
