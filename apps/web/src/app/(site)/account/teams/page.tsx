import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Plus } from 'lucide-react';
import type { MyTeamsDto } from '@rivala/shared';
import { AccountNav } from '@/components/account/account-nav';
import { Panel } from '@/components/account/account-panels';
import { SportIcon } from '@/components/brand/sport-icon';
import { InvitationList } from '@/components/teams/invitation-list';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { apiGet } from '@/lib/api.server';
import { requireFlag, requireMe } from '@/lib/pages.server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('teams');
  return { title: t('myTeams'), robots: { index: false } };
}

export default async function AccountTeamsPage() {
  const settings = await requireFlag('module.teams');
  await requireMe('/account/teams');
  const [t, tp, mine] = await Promise.all([getTranslations('teams'), getTranslations('players'), apiGet<MyTeamsDto>('/me/teams')]);

  return (
    <div className="wrap py-10 md:py-16">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-5xl">{t('myTeams')}</h1>
        <ButtonLink href="/teams/new" size="sm">
          <Plus className="size-4" aria-hidden />
          {t('new')}
        </ButtonLink>
      </header>
      <AccountNav players={Boolean(settings.flags['module.players'])} teams />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <Panel title={t('memberships')}>
            {mine.memberships.length === 0 ? (
              <EmptyState message={t('noMemberships')} action={<ButtonLink href="/teams" variant="outline" size="sm">{t('browse')}</ButtonLink>} />
            ) : (
              <ul className="divide-y divide-line">
                {mine.memberships.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <Avatar name={m.team.name} src={m.team.logoUrl} size="md" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/teams/${m.team.slug}`} className="truncate font-semibold text-fg hover:underline">
                        {m.team.name}
                      </Link>
                      <p className="flex items-center gap-1.5 text-xs text-muted">
                        <SportIcon icon={m.team.sport.icon} className="size-3.5" />
                        {[m.team.sport.name, m.number !== null ? `#${m.number}` : null, m.position].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {m.role !== 'MEMBER' ? <Badge tone={m.role === 'CAPTAIN' ? 'accent' : 'away'}>{tp(`role.${m.role}`)}</Badge> : null}
                    {m.role !== 'MEMBER' ? (
                      <ButtonLink href={`/teams/${m.team.slug}/manage`} variant="outline" size="sm">
                        {t('manage')}
                      </ButtonLink>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {mine.teamInbox.length ? (
            <Panel title={t('offers')} hint={t('offersHint')}>
              <InvitationList items={mine.teamInbox} view="inbox" emptyLabel={t('noOffers')} />
            </Panel>
          ) : null}
        </div>
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <Panel title={t('invitations')}>
            <InvitationList items={mine.invitations} view="received" emptyLabel={t('noInvitations')} />
          </Panel>
          <Panel title={t('requests')}>
            <InvitationList items={mine.requests} view="sent" emptyLabel={t('noRequests')} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
