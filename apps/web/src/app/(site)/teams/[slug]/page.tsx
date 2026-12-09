import type { Metadata } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import { MapPin, Users } from 'lucide-react';
import type { TeamDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { MatchCard, matchMeta } from '@/components/home/match-card';
import { RankingBadges } from '@/components/players/ranking-badges';
import { Roster } from '@/components/teams/roster';
import { TeamActions } from '@/components/teams/team-actions';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { formatDate } from '@/lib/format';
import { apiOr404, requireFlag } from '@/lib/pages.server';
import { getMe } from '@/lib/site';

type Params = Promise<{ slug: string }>;

const loadTeam = cache((slug: string) => apiOr404<TeamDto>(`/teams/${encodeURIComponent(slug)}`));

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  await requireFlag('module.teams');
  const team = await loadTeam((await params).slug);
  const description = team.description ?? `${team.name} · ${team.sport.name}${team.city ? ` · ${team.city}` : ''}`;
  return {
    title: team.name,
    description,
    alternates: { canonical: `/teams/${team.slug}` },
    openGraph: { title: team.name, description, ...(team.logoUrl ? { images: [team.logoUrl] } : {}) },
    robots: team.archived ? { index: false } : undefined,
  };
}

export default async function TeamPage({ params }: { params: Params }) {
  const settings = await requireFlag('module.teams');
  const team = await loadTeam((await params).slug);
  const [t, tp, th, locale, me] = await Promise.all([getTranslations('teams'), getTranslations('players'), getTranslations('home'), getLocale(), getMe()]);
  const linkPlayers = Boolean(settings.flags['module.players']);

  return (
    <div>
      <section className="relative isolate overflow-hidden bg-ink-950 text-cream">
        {team.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={team.coverUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover opacity-50" />
        ) : (
          <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_80%_10%,rgb(225_29_72/0.3),transparent_55%)]" />
        )}
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-ink-950 via-ink-950/60 to-transparent" />
        <div className="wrap flex flex-col gap-6 pb-8 pt-24 md:flex-row md:items-end md:pt-36">
          <Avatar name={team.name} src={team.logoUrl} size="xl" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-cream/75">
              <SportIcon icon={team.sport.icon} className="size-4" />
              {team.sport.name}
            </p>
            <h1 className="mt-2 font-display text-5xl font-extrabold uppercase leading-none tracking-tight md:text-7xl">{team.name}</h1>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-cream/75">
              {team.city ? (
                <li className="flex items-center gap-1.5">
                  <MapPin className="size-4" aria-hidden />
                  {team.city}
                </li>
              ) : null}
              <li className="flex items-center gap-1.5">
                <Users className="size-4" aria-hidden />
                {t('rosterCount', { count: team.roster.length, limit: team.rosterLimit })}
              </li>
              <li>{t('founded', { date: formatDate(team.createdAt, locale, { month: 'long', year: 'numeric' }) })}</li>
            </ul>
          </div>
          <TeamActions team={team} signedIn={Boolean(me)} />
        </div>
      </section>

      <div className="wrap grid grid-cols-1 gap-8 py-10 lg:grid-cols-12">
        <div className="min-w-0 space-y-8 lg:col-span-8">
          {team.description ? (
            <p dir="auto" className="whitespace-pre-line text-muted">
              {team.description}
            </p>
          ) : null}
          <section aria-labelledby="standing">
            <h2 id="standing" className="mb-4 font-display text-2xl font-bold uppercase tracking-tight text-fg">
              {tp('standing')}
            </h2>
            <RankingBadges rankings={team.rankings} />
          </section>
          <section aria-labelledby="results">
            <h2 id="results" className="mb-4 font-display text-2xl font-bold uppercase tracking-tight text-fg">
              {tp('recentResults')}
            </h2>
            {team.recentResults.length === 0 ? (
              <EmptyState message={tp('noResults')} />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {team.recentResults.map((m) => (
                  <li key={m.id} className="min-w-0">
                    <MatchCard match={m} liveLabel={th('live.live')} finalLabel={th('results.final')} meta={matchMeta(m, locale)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <aside className="min-w-0 space-y-6 lg:col-span-4">
          <section aria-labelledby="roster">
            <h2 id="roster" className="mb-4 font-display text-2xl font-bold uppercase tracking-tight text-fg">
              {t('roster')}
            </h2>
            {team.roster.length ? <Roster members={team.roster} linkPlayers={linkPlayers} /> : <EmptyState message={t('noMembers')} />}
          </section>
          {team.former.length ? (
            <Card className="p-5">
              <h2 className="mb-3 font-display text-xl font-bold uppercase text-fg">{t('former')}</h2>
              <ul className="space-y-2 text-sm">
                {team.former.slice(0, 12).map((m) => (
                  <li key={m.id} className="flex justify-between gap-3 text-muted">
                    {linkPlayers ? (
                      <Link href={`/players/${m.player.handle}`} className="truncate hover:underline">
                        {m.player.fullName}
                      </Link>
                    ) : (
                      <span className="truncate">{m.player.fullName}</span>
                    )}
                    <span className="shrink-0 tabular">{m.leftAt ? formatDate(m.leftAt, locale) : ''}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
