import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { PrivacyToggles } from '@/components/forms/privacy-toggles';
import { apiResponse, renderWithIntl } from './render';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

afterEach(() => vi.unstubAllGlobals());

describe('PrivacyToggles', () => {
  it('sends only the changed key under privacy, with the CSRF header', async () => {
    const fetch = vi.fn().mockResolvedValue(apiResponse({}));
    vi.stubGlobal('fetch', fetch);
    renderWithIntl(<PrivacyToggles initial={{ showAge: false, showCity: true, showFollowers: true }} />);

    const age = screen.getByRole('switch', { name: 'Show my age' });
    expect(age.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(age);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/v1/me/profile');
    expect(init.method).toBe('PATCH');
    expect(init.headers['x-rivala-csrf']).toBe('1');
    expect(JSON.parse(init.body)).toEqual({ privacy: { showAge: true } });
    expect(age.getAttribute('aria-checked')).toBe('true');
  });

  it('puts the switch back when saving fails', async () => {
    const fetch = vi.fn().mockResolvedValue(apiResponse({ code: 'FORBIDDEN', message: 'no' }, 403));
    vi.stubGlobal('fetch', fetch);
    renderWithIntl(<PrivacyToggles initial={{ showAge: false, showCity: true, showFollowers: true }} />);
    const city = screen.getByRole('switch', { name: 'Show my city' });
    fireEvent.click(city);
    expect(city.getAttribute('aria-checked')).toBe('false');
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await waitFor(() => expect(city.getAttribute('aria-checked')).toBe('true'));
    expect(await screen.findByText('You don’t have permission to do that.'.replace('’', "'"))).toBeTruthy();
  });
});
