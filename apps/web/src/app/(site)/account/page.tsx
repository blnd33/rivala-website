import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Panel, ProfileForm, SessionList, type SessionRow } from '@/components/account/account-panels';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { apiTry } from '@/lib/api.server';
import { getMe } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('account');
  return { title: t('title'), robots: { index: false } };
}

export default async function AccountPage() {
  const me = await getMe();
  if (!me) redirect('/login?next=/account');
  const [t, sessions] = await Promise.all([getTranslations(), apiTry<SessionRow[]>('/auth/sessions')]);
  const name = me.profile?.fullName ?? me.username;

  return (
    <div className="wrap py-10 md:py-16">
      <header className="mb-10 flex flex-wrap items-center gap-5">
        <Avatar name={name} src={me.profile?.avatarUrl} size="lg" side="home" />
        <div className="min-w-0">
          <h1 className="font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-5xl">{name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>@{me.username}</span>
            {me.rivalaId ? (
              <Badge tone="accent">
                {t('nav.rivalaId')} <span dir="ltr">{me.rivalaId}</span>
              </Badge>
            ) : null}
            {[me.profile?.city, me.profile?.country].filter(Boolean).join(', ')}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <Panel title={t('account.profile')}>
            <ProfileForm fullName={name} bio={me.profile?.bio ?? null} />
          </Panel>
          <Panel title={t('account.sessions')} hint={t('account.sessionsHint')}>
            <SessionList sessions={sessions ?? []} />
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <Panel title={t('account.preferences')}>
            <p className="mb-2 text-sm font-medium text-fg">{t('prefs.language')}</p>
            <LanguageSwitcher signedIn variant="list" />
            <div className="mt-6 flex items-center justify-between rounded-md border border-line px-4 py-3">
              <span className="text-sm font-medium text-fg">{t('prefs.theme')}</span>
              <ThemeToggle signedIn />
            </div>
          </Panel>
          <Panel title={t('account.roles')}>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">{t('auth.email')}</dt>
                <dd className="truncate text-fg" dir="ltr">
                  {me.email}
                </dd>
              </div>
              {me.phone ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">{t('auth.phone')}</dt>
                  <dd className="text-fg" dir="ltr">
                    {me.phone}
                  </dd>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {me.roles.map((r) => (
                  <Badge key={r} tone="away">
                    {r.replace(/_/g, ' ')}
                  </Badge>
                ))}
              </div>
            </dl>
          </Panel>
        </div>
      </div>
    </div>
  );
}
