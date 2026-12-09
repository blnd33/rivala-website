import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { OwnSportDto } from '@rivala/shared';
import { AccountNav } from '@/components/account/account-nav';
import { Panel, ProfileForm, SessionList, type SessionRow } from '@/components/account/account-panels';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { apiTry } from '@/lib/api.server';
import { getMe, getSettings } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('account');
  return { title: t('title'), robots: { index: false } };
}

export default async function AccountPage() {
  const me = await getMe();
  if (!me) redirect('/login?next=/account');
  const [t, sessions, settings] = await Promise.all([getTranslations(), apiTry<SessionRow[]>('/auth/sessions'), getSettings()]);
  const players = Boolean(settings.flags['module.players']);
  const teams = Boolean(settings.flags['module.teams']);
  const mySports = players && me.rivalaId ? ((await apiTry<OwnSportDto[]>('/me/sports')) ?? []) : null;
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

      <AccountNav players={players} teams={teams} />

      {mySports && mySports.length === 0 ? (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-accent/40 bg-accent/[0.07] px-5 py-4">
          <div>
            <p className="font-display text-xl font-bold uppercase text-fg">{t('account.completeSports.title')}</p>
            <p className="text-sm text-muted">{t('account.completeSports.body')}</p>
          </div>
          <ButtonLink href="/onboarding/sports">{t('account.completeSports.action')}</ButtonLink>
        </div>
      ) : null}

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
