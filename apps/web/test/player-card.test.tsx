import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import type { PlayerCardDto } from '@rivala/shared';
import { PlayerCard, isPodium } from '@/components/players/player-card';
import { renderWithIntl } from './render';

const base: PlayerCardDto = {
  id: 'p1',
  rivalaId: 'RVL-000101',
  handle: 'aram',
  fullName: 'Aram Kareem',
  avatarUrl: null,
  city: 'Duhok',
  sport: { slug: 'padel', name: 'Padel', icon: 'padel' },
  ranking: { position: 2, points: 1228, provisional: false },
};

describe('PlayerCard', () => {
  it('shows "Provisional" instead of a position for provisional players', () => {
    renderWithIntl(<PlayerCard player={{ ...base, ranking: { position: null, points: 1000, provisional: true } }} />);
    expect(screen.getByText('Provisional')).toBeTruthy();
    expect(screen.queryByTestId('player-position')).toBeNull();
  });

  it('uses the gold accent only for positions 1–3', () => {
    const { unmount } = renderWithIntl(<PlayerCard player={base} />);
    expect(screen.getByTestId('player-position').className).toContain('text-gold');
    unmount();
    renderWithIntl(<PlayerCard player={{ ...base, ranking: { position: 4, points: 1100, provisional: false } }} />);
    expect(screen.getByTestId('player-position').className).not.toContain('text-gold');
    expect([1, 2, 3].every(isPodium)).toBe(true);
    expect([0, 4, null].some(isPodium)).toBe(false);
  });

  it('renders no city when the player hides it', () => {
    renderWithIntl(<PlayerCard player={{ ...base, city: null }} />);
    expect(screen.queryByTestId('player-city')).toBeNull();
    expect(screen.queryByText('Duhok')).toBeNull();
  });

  it('links to the profile by handle and mirrors in RTL locales', () => {
    renderWithIntl(<PlayerCard player={base} />, 'ckb');
    expect(screen.getByRole('link').getAttribute('href')).toBe('/players/aram');
    expect(screen.getByText('RVL-000101').getAttribute('dir')).toBe('ltr');
  });
});
