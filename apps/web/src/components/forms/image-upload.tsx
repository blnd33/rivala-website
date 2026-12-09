'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { apiSend, apiUpload } from '@/lib/api.client';
import { cn } from '@/lib/cn';
import { useApiError } from '@/lib/use-api-error';

/** Types the API accepts; anything else is refused before it is sent. */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Client-side check before uploading: returns the message key of the problem, or null. */
export function checkImage(file: File, maxBytes: number): 'tooLarge' | 'wrongType' | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'wrongType';
  if (file.size > maxBytes) return 'tooLarge';
  return null;
}

/**
 * Picks an image, previews it at once, uploads it with progress and refreshes the page so the
 * header avatar and every other copy of the image update. The API re-encodes the upload; the
 * preview is only the local file until the upload finishes.
 */
export function ImageUpload({
  endpoint,
  current,
  shape,
  label,
  maxBytes,
  name,
}: {
  /** API path that takes POST (upload) and DELETE (remove), such as /me/avatar. */
  endpoint: string;
  current: string | null;
  shape: 'circle' | 'wide';
  label: string;
  maxBytes: number;
  /** Used for the initials shown when there is no image. */
  name?: string;
}) {
  const t = useTranslations('upload');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [preview, setPreview] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const shown = preview ?? current;
  const mb = Math.round(maxBytes / 1024 / 1024);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function pick(file: File | undefined) {
    if (!file) return;
    const problem = checkImage(file, maxBytes);
    if (problem) {
      setError(t(problem, { mb }));
      return;
    }
    setError(null);
    setPreview(URL.createObjectURL(file));
    setProgress(0);
    try {
      await apiUpload(endpoint, file, setProgress);
      toast.success(t('saved'));
      router.refresh();
    } catch (err) {
      setPreview(null);
      setError(apiError(err));
    } finally {
      setProgress(null);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    setRemoving(true);
    try {
      await apiSend('DELETE', endpoint);
      setPreview(null);
      toast.success(t('removed'));
      router.refresh();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setRemoving(false);
    }
  }

  const busy = progress !== null;
  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-medium text-fg">{label}</span>
      <div className={cn('flex gap-4', shape === 'wide' ? 'flex-col' : 'items-center')}>
        <div
          className={cn(
            'relative shrink-0 overflow-hidden bg-surface-raised ring-1 ring-line',
            shape === 'circle' ? 'size-24 rounded-full' : 'aspect-[8/3] w-full rounded-md',
          )}
        >
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt="" className="size-full object-cover" />
          ) : (
            <span aria-hidden className="flex size-full items-center justify-center font-display text-2xl font-bold text-muted">
              {name ? name.slice(0, 1).toUpperCase() : <ImagePlus className="size-6" />}
            </span>
          )}
          {busy ? (
            <span className="absolute inset-x-0 bottom-0 h-1.5 bg-ink-950/40">
              <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            id={id}
            type="file"
            accept={IMAGE_TYPES.join(',')}
            className="sr-only"
            aria-label={label}
            onChange={(e) => pick(e.target.files?.[0])}
          />
          <Button variant="outline" size="sm" onClick={() => input.current?.click()} loading={busy}>
            {busy ? t('uploading', { percent: Math.round((progress ?? 0) * 100) }) : shown ? t('change') : t('choose')}
          </Button>
          {current && !busy ? (
            <Button variant="ghost" size="sm" onClick={remove} loading={removing}>
              <Trash2 className="size-4" aria-hidden />
              {t('remove')}
            </Button>
          ) : null}
          <p className="w-full text-xs text-muted">{t('hint', { mb })}</p>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
