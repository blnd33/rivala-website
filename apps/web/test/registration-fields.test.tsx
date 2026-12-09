import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { RegistrationFieldDef } from '@rivala/shared';
import { RegistrationFields } from '@/components/forms/registration-fields';
import { renderWithIntl } from './render';

const FIELDS: RegistrationFieldDef[] = [
  { key: 'position', label: 'Position', type: 'SELECT', options: ['Goalkeeper', 'Defender', 'Forward'], required: true },
  { key: 'foot', label: 'Strong foot', type: 'TEXT', options: [], required: false },
  { key: 'years', label: 'Years playing', type: 'NUMBER', options: [], required: false },
];

function setup(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  renderWithIntl(<RegistrationFields idPrefix="football" fields={FIELDS} submitLabel="Save" onSubmit={onSubmit} />);
  return onSubmit;
}

describe('RegistrationFields', () => {
  it('marks required fields and blocks submit until they are answered', async () => {
    const onSubmit = setup();
    expect(screen.getByLabelText('Position *')).toBeTruthy();
    expect(screen.getByLabelText('Strong foot')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Position *'), { target: { value: 'Defender' } });
    expect(save.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Years playing'), { target: { value: '7' } });
    fireEvent.click(save);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ position: 'Defender', years: 7 }));
  });

  it('offers exactly the sport’s options for a SELECT', () => {
    setup();
    const options = [...(screen.getByLabelText('Position *') as HTMLSelectElement).options].map((o) => o.value).filter(Boolean);
    expect(options).toEqual(['Goalkeeper', 'Defender', 'Forward']);
  });

  it('shows the API’s field errors under the field', async () => {
    const { ApiError } = await import('@/lib/api-error');
    setup(vi.fn().mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR', 'bad', { foot: 'Too long' })));
    fireEvent.change(screen.getByLabelText('Position *'), { target: { value: 'Forward' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Too long')).toBeTruthy();
  });
});
