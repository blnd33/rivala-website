import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RankMovement } from '@/components/ui/rank-movement';

describe('RankMovement', () => {
  it('says how far a player climbed, not only with colour', () => {
    render(<RankMovement position={3} previous={7} />);
    const badge = screen.getByRole('img', { name: 'Up 4' });
    expect(badge.textContent).toBe('4');
    expect(badge.className).toContain('text-success');
  });

  it('says how far a player dropped', () => {
    render(<RankMovement position={9} previous={5} />);
    expect(screen.getByRole('img', { name: 'Down 4' }).className).toContain('text-danger');
  });

  it('shows no change and new entries', () => {
    render(<RankMovement position={2} previous={2} />);
    expect(screen.getByRole('img', { name: 'No change' })).toBeTruthy();
    render(<RankMovement position={1} previous={null} newLabel="Nouveau" />);
    expect(screen.getByText('Nouveau')).toBeTruthy();
  });
});
