'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ProfilePrivacy } from '@rivala/shared';
import { Switch } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { useApiError } from '@/lib/use-api-error';

const KEYS = ['showCity', 'showAge', 'showFollowers'] as const;

/** One switch per public field. Each change is saved at once as `{ privacy: { <key>: value } }`. */
export function PrivacyToggles({ initial }: { initial: ProfilePrivacy }) {
  const t = useTranslations('privacy');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  async function change(key: (typeof KEYS)[number], next: boolean) {
    const before = value;
    setValue({ ...value, [key]: next });
    setBusy(key);
    try {
      await apiSend('PATCH', '/me/profile', { privacy: { [key]: next } });
      toast.success(t('saved'));
      router.refresh();
    } catch (err) {
      setValue(before);
      toast.error(apiError(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ul className="divide-y divide-line">
      {KEYS.map((key) => (
        <li key={key} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="text-sm font-medium text-fg">{t(`${key}.label`)}</p>
            <p className="text-xs text-muted">{t(`${key}.hint`)}</p>
          </div>
          <Switch checked={value[key]} onChange={(v) => change(key, v)} label={t(`${key}.label`)} disabled={busy !== null} />
        </li>
      ))}
    </ul>
  );
}
