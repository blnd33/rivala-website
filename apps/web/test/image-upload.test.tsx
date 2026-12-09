import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { ImageUpload, checkImage } from '@/components/forms/image-upload';
import { renderWithIntl } from './render';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const MB = 1024 * 1024;

function file(size: number, type = 'image/jpeg') {
  const f = new File(['x'], 'photo.jpg', { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

afterEach(() => vi.unstubAllGlobals());

describe('ImageUpload', () => {
  it('refuses a 6 MB photo before sending it, with the size message', () => {
    const open = vi.fn();
    vi.stubGlobal('XMLHttpRequest', vi.fn(() => ({ open })));
    renderWithIntl(<ImageUpload endpoint="/me/avatar" current={null} shape="circle" label="Profile photo" maxBytes={5 * MB} />);
    fireEvent.change(screen.getByLabelText('Profile photo'), { target: { files: [file(6 * MB)] } });
    expect(screen.getByRole('alert').textContent).toBe('This photo is larger than 5 MB. Choose a smaller one.');
    expect(open).not.toHaveBeenCalled();
  });

  it('checks type and size', () => {
    expect(checkImage(file(1 * MB, 'image/svg+xml'), 5 * MB)).toBe('wrongType');
    expect(checkImage(file(6 * MB), 5 * MB)).toBe('tooLarge');
    expect(checkImage(file(1 * MB, 'image/webp'), 5 * MB)).toBeNull();
  });
});
