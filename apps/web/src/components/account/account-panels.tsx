'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Laptop, Smartphone } from 'lucide-react';
import { updateAccountSchema } from '@rivala/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { ApiError } from '@/lib/api-error';
import { formatDateTime } from '@/lib/format';

export type SessionRow = { id: string; userAgent: string | null; ip: string | null; createdAt: string; lastUsedAt: string; current: boolean };

export function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 md:p-6">
      <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-fg">{title}</h2>
      {hint ? <p className="mt-1 text-sm text-muted">{hint}</p> : null}
      <div className="mt-5">{children}</div>
    </Card>
  );
}

export function ProfileForm({ fullName, bio }: { fullName: string; bio: string | null }) {
  const t = useTranslations();
  const toast = useToast();
  const router = useRouter();
  const [error, setError] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = updateAccountSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) {
      setError({ fullName: t('auth.validation.fullName') });
      return;
    }
    setError({});
    setSaving(true);
    try {
      await apiSend('PATCH', '/auth/me', parsed.data);
      toast.success(t('account.saved'));
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('auth.errors.generic'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <Field label={t('auth.fullName')} htmlFor="fullName" error={error.fullName}>
        <Input id="fullName" name="fullName" defaultValue={fullName} autoComplete="name" invalid={Boolean(error.fullName)} />
      </Field>
      <Field label={t('account.bio')} htmlFor="bio" hint={t('common.optional')}>
        <Textarea id="bio" name="bio" defaultValue={bio ?? ''} maxLength={500} rows={3} />
      </Field>
      <Button type="submit" loading={saving}>
        {saving ? t('common.saving') : t('common.save')}
      </Button>
    </form>
  );
}

function deviceName(ua: string | null, fallback: string) {
  if (!ua) return fallback;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  return [browser, os].filter(Boolean).join(' · ') || fallback;
}

export function SessionList({ sessions }: { sessions: SessionRow[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function revoke(id: string) {
    setBusy(id);
    try {
      await apiSend('DELETE', `/auth/sessions/${id}`);
      toast.success(t('account.revoked'));
      router.refresh();
    } catch {
      toast.error(t('auth.errors.generic'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ul className="divide-y divide-line">
      {sessions.map((s) => {
        const mobile = /iPhone|Android|Mobile/.test(s.userAgent ?? '');
        const Icon = mobile ? Smartphone : Laptop;
        return (
          <li key={s.id} className="flex items-center gap-4 py-3.5 first:pt-0 last:pb-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-raised text-muted">
              <Icon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium text-fg">
                {deviceName(s.userAgent, t('account.unknownDevice'))}
                {s.current ? <Badge tone="success">{t('account.current')}</Badge> : null}
              </p>
              <p className="truncate text-xs text-muted">
                {t('account.lastActive', { when: formatDateTime(s.lastUsedAt, locale) })}
                {s.ip ? (
                  <>
                    {' · '}
                    <span dir="ltr">{s.ip}</span>
                  </>
                ) : null}
              </p>
            </div>
            {s.current ? null : (
              <Button variant="outline" size="sm" onClick={() => revoke(s.id)} loading={busy === s.id}>
                {t('account.revoke')}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
