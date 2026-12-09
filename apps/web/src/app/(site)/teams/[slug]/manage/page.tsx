import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { MyTeamsDto, TeamDto } from '@rivala/shared';
import { Panel } from '@/components/account/account-panels';
import { ImageUpload } from '@/components/forms/image-upload';
import { InvitationList } from '@/components/teams/invitation-list';
import { InviteDialog } from '@/components/teams/invite-dialog';
import { Roster } from '@/components/teams/roster';
import { TeamSettings } from '@/components/teams/team-settings';
import { ButtonLink } from '@/components/ui/button';
import { apiTry } from '@/lib/api.server';
import { apiOr404, requireFlag, requireMe } from '@/lib/pages.server';

type Params = Promise<{ slug: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('teams');
  return { title: t('manage'), robots: { index: false } };
}

/** Captains, vice-captains and admins with teams.write. Vice-captains get no hand-over or archive. */
export default async function ManageTeamPage({ params }: { params: Params }) {
  const settings = await requireFlag('module.teams');
  const { slug } = await params;
  const me = await requireMe(`/teams/${slug}/manage`);
  const team = await apiOr404<TeamDto>(`/teams/${encodeURIComponent(slug)}`);
  if (!team.viewer.canManage) notFound();
  const [t, mine, cities] = await Promise.all([
    getTranslations('teams'),
    apiTry<MyTeamsDto>('/me/teams'),
    apiTry<{ id: string; name: string }[]>('/cities'),
  ]);
  // Admins who are not in the team manage it with captain powers.
  const captain = team.viewer.isCaptain || team.viewer.role === null;
  const inbox = (mine?.teamInbox ?? []).filter((i) => i.team.id === team.id);
  const full = team.roster.length >= team.rosterLimit;

  return (
    <div className="wrap py-10 md:py-16">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent-text">{t('manage')}</p>
          <h1 className="mt-1 font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-5xl">{team.name}</h1>
        </div>
        <ButtonLink href={`/teams/${team.slug}`} variant="outline" size="sm">
          {t('viewTeam')}
        </ButtonLink>
      </header>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <Panel title={t('roster')} hint={t('rosterCount', { count: team.roster.length, limit: team.rosterLimit })}>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              {full ? (
                <p className="text-sm text-muted">{t('rosterFull')}</p>
              ) : (
                <InviteDialog teamId={team.id} sport={team.sport} excludeRivalaIds={team.roster.map((m) => m.player.rivalaId)} />
              )}
            </div>
            <Roster
              members={team.roster}
              linkPlayers={Boolean(settings.flags['module.players'])}
              manage={{ teamId: team.id, captain, selfRivalaId: me.rivalaId }}
            />
          </Panel>
          <Panel title={t('offers')} hint={t('offersHint')}>
            <InvitationList items={inbox} view="inbox" emptyLabel={t('noOffers')} />
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <Panel title={t('details')}>
            <TeamSettings team={{ id: team.id, name: team.name, cityId: team.cityId, description: team.description }} cities={cities ?? []} canArchive={captain} />
          </Panel>
          <Panel title={t('images')}>
            <div className="space-y-6">
              <ImageUpload endpoint={`/teams/${team.id}/logo`} current={team.logoUrl} shape="circle" label={t('logo')} maxBytes={settings.uploads.maxBytes} name={team.name} />
              <ImageUpload endpoint={`/teams/${team.id}/cover`} current={team.coverUrl} shape="wide" label={t('cover')} maxBytes={settings.uploads.maxBytes} />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
