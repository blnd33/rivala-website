import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import type { TeamDto, TeamMemberDto, TeamRoleKey } from '@rivala/shared';
import { Roster, sortRoster } from '@/components/teams/roster';
import { TeamActions } from '@/components/teams/team-actions';
import { renderWithIntl } from './render';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

let n = 0;
function member(name: string, role: TeamRoleKey, number: number | null): TeamMemberDto {
  n += 1;
  return {
    id: `m${n}`,
    role,
    number,
    position: null,
    joinedAt: '2026-01-01T00:00:00.000Z',
    leftAt: null,
    player: { id: `p${n}`, rivalaId: `RVL-00010${n}`, handle: name.toLowerCase(), fullName: name, avatarUrl: null, city: null },
  };
}

const MEMBERS = [member('Dara', 'MEMBER', 9), member('Hemin', 'MEMBER', null), member('Azad', 'VICE_CAPTAIN', 4), member('Shvan', 'MEMBER', 2), member('Kawa', 'CAPTAIN', 10)];

function viewer(over: Partial<TeamDto['viewer']> = {}): TeamDto['viewer'] {
  return { role: null, canManage: false, isCaptain: false, pending: null, canRequest: false, ...over };
}

describe('Roster', () => {
  it('lists captain, vice-captain, then members by number (no number last)', () => {
    expect(sortRoster(MEMBERS).map((m) => m.player.fullName)).toEqual(['Kawa', 'Azad', 'Shvan', 'Dara', 'Hemin']);
    renderWithIntl(<Roster members={MEMBERS} linkPlayers={false} />);
    expect(screen.getAllByTestId('roster-row').map((r) => r.textContent)).toEqual([
      expect.stringContaining('Kawa'),
      expect.stringContaining('Azad'),
      expect.stringContaining('Shvan'),
      expect.stringContaining('Dara'),
      expect.stringContaining('Hemin'),
    ]);
  });

  it('shows no manage actions to plain visitors and members', () => {
    renderWithIntl(<Roster members={MEMBERS} linkPlayers />);
    expect(screen.queryAllByTestId('member-actions')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Kawa' }).getAttribute('href')).toBe('/players/kawa');
  });

  it('gives a vice-captain no hand-over and no role changes', () => {
    renderWithIntl(<Roster members={MEMBERS} linkPlayers={false} manage={{ teamId: 't1', captain: false, selfRivalaId: MEMBERS[2].player.rivalaId }} />);
    expect(screen.getAllByTestId('member-actions')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /captain/i })).toBeNull();
    // Members can be removed; the captain, the other vice-captain and oneself cannot.
    expect(screen.getByRole('button', { name: 'Remove Dara' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove Kawa' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove Azad' })).toBeNull();
  });

  it('gives the captain hand-over and role changes', () => {
    renderWithIntl(<Roster members={MEMBERS} linkPlayers={false} manage={{ teamId: 't1', captain: true, selfRivalaId: MEMBERS[4].player.rivalaId }} />);
    expect(screen.getByRole('button', { name: 'Make Dara captain' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Make member' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make Kawa captain' })).toBeNull();
  });
});

describe('TeamActions', () => {
  const team = { id: 't1', slug: 'zakho-lions', name: 'Zakho Lions', archived: false };

  it('shows the archived notice and no join button on an archived team', () => {
    renderWithIntl(<TeamActions team={{ ...team, archived: true, viewer: viewer({ canRequest: true }) }} signedIn />);
    expect(screen.getByRole('status').textContent).toContain('archived');
    expect(screen.queryByTestId('join-button')).toBeNull();
  });

  it('offers to join when the API says the viewer may ask', () => {
    renderWithIntl(<TeamActions team={{ ...team, viewer: viewer({ canRequest: true }) }} signedIn />);
    expect(screen.getByTestId('join-button')).toBeTruthy();
  });

  it('shows accept and decline for a pending invitation', () => {
    renderWithIntl(<TeamActions team={{ ...team, viewer: viewer({ pending: { id: 'i1', kind: 'INVITE' } }) }} signedIn />);
    expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy();
  });
});
