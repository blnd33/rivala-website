import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { visibleNav } from '@/components/admin/nav';
import type { AdminSeason } from '@/components/admin/admin-types';
import { AdjustDialog, adjustmentPreview } from '@/components/admin/rankings-admin';
import { SeasonsManager } from '@/components/admin/seasons-manager';
import { defaultParameters, rankingParameterError } from '@/components/admin/sports-manager';
import { renderWithIntl } from './render';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
const send = vi.fn();
vi.mock('@/lib/api.client', () => ({ apiSend: (...args: unknown[]) => send(...args) }));

const season = (status: AdminSeason['status'], slug: string): AdminSeason => ({
  id: slug,
  name: slug,
  slug,
  startsAt: '2026-01-01T00:00:00.000Z',
  endsAt: '2026-12-31T00:00:00.000Z',
  status,
  carryover: { reset: 'soft', carryoverPercent: 50 },
  matches: 0,
  rankings: 0,
});

describe('admin navigation', () => {
  const all = ['admin.access', 'players.write', 'teams.write', 'seasons.write', 'rankings.write'];
  const hrefs = (groups: ReturnType<typeof visibleNav>) => groups.flatMap((g) => g.items.map((i) => i.href));

  it('hides a module whose flag is off, like the public nav', () => {
    expect(hrefs(visibleNav(all, { 'module.players': true }))).toContain('/admin/players');
    expect(hrefs(visibleNav(all, {}))).not.toContain('/admin/players');
    expect(hrefs(visibleNav(all, { 'module.rankings': true }))).toEqual(expect.arrayContaining(['/admin/seasons', '/admin/rankings']));
  });

  it('hides a screen the role has no permission for', () => {
    const flags = { 'module.players': true, 'module.teams': true, 'module.rankings': true };
    const nav = hrefs(visibleNav(['admin.access', 'teams.write'], flags));
    expect(nav).toContain('/admin/teams');
    expect(nav).not.toContain('/admin/rankings');
    expect(nav).not.toContain('/admin/players');
  });
});

describe('adjustment form', () => {
  it('previews the resulting points and needs a 10-character reason', () => {
    expect(adjustmentPreview(1210, '25', 'Score fix for match 12')).toMatchObject({ after: 1235, ready: true });
    expect(adjustmentPreview(1210, '-40', 'too short')).toMatchObject({ after: 1170, ready: false });
    expect(adjustmentPreview(1210, '-40', 'too short').problems.reason).toMatch(/at least 10/);
    expect(adjustmentPreview(1210, '0', 'A long enough reason').problems.delta).toBeTruthy();
    expect(adjustmentPreview(1210, '1001', 'A long enough reason').problems.delta).toMatch(/1000/);
  });

  it('does not send until the reason is long enough', () => {
    send.mockReset();
    renderWithIntl(
      <AdjustDialog
        context={{ sport: { id: 's1', name: 'Padel' }, season: { id: 'x1', name: 'Season 2026' } }}
        subject={{ kind: 'player', id: 'p1', name: 'Aram', points: 1210 }}
        onClose={() => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Points to add/), { target: { value: '15' } });
    expect(screen.getByTestId('adjust-preview').textContent).toContain('1225');
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'typo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply adjustment' }));
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText(/at least 10 characters/)).toBeTruthy();
  });
});

describe('seasons', () => {
  it('offers only the move each state allows', () => {
    renderWithIntl(<SeasonsManager seasons={[season('DRAFT', 'd'), season('ACTIVE', 'a'), season('CLOSED', 'c'), season('ARCHIVED', 'z')]} />);
    const buttons = (slug: string) =>
      within(screen.getByTestId(`season-${slug}`))
        .queryAllByRole('button')
        .map((b) => b.textContent?.trim() || b.getAttribute('aria-label'));
    expect(buttons('d')).toEqual(['Activate', 'Edit d', 'Delete d']);
    expect(buttons('a')).toEqual(['Close', 'Edit a']);
    expect(buttons('c')).toEqual(['Archive', 'Edit c']);
    expect(buttons('z')).toEqual([]);
  });
});

describe('ranking rule parameters', () => {
  it('accepts each method’s defaults and names a bad value', () => {
    for (const m of ['ELO', 'PERFORMANCE', 'SEASONAL', 'TOURNAMENT_POINTS']) expect(rankingParameterError(m, defaultParameters(m))).toBeNull();
    expect(rankingParameterError('ELO', { initial: 1200, kFactor: -5 })).toMatch(/kFactor/);
    expect(rankingParameterError('ELO', { initial: 1200, kFactor: 32, typo: 1 })).toBeTruthy();
    expect(rankingParameterError('CUSTOM', {})).toMatch(/not available/);
  });
});
