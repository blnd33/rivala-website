import { getLocale, getTranslations } from 'next-intl/server';
import { BadgeCheck, CalendarDays, MapPin, Trophy, Users } from 'lucide-react';
import type {
  FeaturedPlayerDto,
  MatchCardDto,
  NewsCardDto,
  PlatformStatsDto,
  RankedPlayerDto,
  RankedTeamDto,
  SportDto,
  TournamentCardDto,
  VenueCardDto,
} from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, SectionHeading } from '@/components/ui/card';
import { Photo } from '@/components/ui/photo';
import { EmptyState } from '@/components/ui/states';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { CountUp } from './count-up';
import { MatchCard } from './match-card';
import { PlayerBoard, TeamBoard } from './ranking-board';

function Section({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn('scroll-mt-20 py-16 md:py-24', className)}>
      <div className="wrap">{children}</div>
    </section>
  );
}

function matchMeta(m: MatchCardDto, locale: string) {
  return [m.tournament, m.venue ?? m.city, formatDateTime(m.scheduledAt, locale)].filter(Boolean).join(' · ');
}

/* 2 — Select your sport */
export async function SportsSection({ sports }: { sports: SportDto[] }) {
  const t = await getTranslations('home.sports');
  return (
    <Section id="sports">
      <SectionHeading id="sports-title" title={t('title')} subtitle={t('subtitle')} />
      {sports.length === 0 ? (
        <EmptyState message={t('subtitle')} />
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          {sports.map((s, i) => (
            <li
              key={s.id}
              className={cn('group relative isolate overflow-hidden rounded-lg border border-line bg-surface', i === 0 ? 'col-span-2 aspect-[16/9] md:col-span-1 md:aspect-[4/3]' : 'aspect-[4/3]')}
            >
              {s.coverUrl ? (
                <div className="absolute inset-0 -z-10 transition-transform duration-500 ease-out group-hover:scale-[1.03]">
                  <Photo src={s.coverUrl} alt="" sizes="(min-width: 768px) 33vw, 50vw" />
                </div>
              ) : null}
              <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-ink-950 via-ink-950/55 to-ink-950/5" />
              <div className="flex h-full flex-col justify-between p-3 text-cream sm:p-4">
                <span className="inline-flex size-9 items-center justify-center rounded-md bg-ink-950/60 backdrop-blur-sm">
                  <SportIcon icon={s.icon} className="size-5" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-cream/70 sm:text-[11px]">
                    {s.type === 'TEAM' ? t('team', { size: s.teamSize }) : s.type === 'DOUBLES' ? t('doubles') : t('individual')}
                  </p>
                  <h3 className="mt-0.5 font-display text-xl font-bold uppercase leading-tight tracking-tight sm:text-2xl">{s.name}</h3>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* 3 — Live matches */
export async function LiveSection({ matches }: { matches: MatchCardDto[] }) {
  const t = await getTranslations('home');
  const locale = await getLocale();
  return (
    <Section id="live" className="bg-surface-sunken">
      <SectionHeading
        id="live-title"
        title={t('live.title')}
        subtitle={t('live.subtitle')}
        action={matches.length ? <Badge tone="live">{t('hero.liveNow', { count: matches.length })}</Badge> : undefined}
      />
      {matches.length === 0 ? (
        <EmptyState message={t('live.empty')} />
      ) : (
        <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0">
          {matches.map((m) => (
            <li key={m.id} className="w-[85%] shrink-0 snap-start md:w-auto">
              <MatchCard match={m} liveLabel={t('live.live')} finalLabel={t('results.final')} meta={matchMeta(m, locale)} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* 4 + 5 — Rankings */
export async function RankingsSection({ players, teams }: { players: RankedPlayerDto[]; teams: RankedTeamDto[] }) {
  const t = await getTranslations('home');
  return (
    <Section id="rankings">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="min-w-0 lg:col-span-7">
          <SectionHeading id="rankings-title" title={t('topPlayers.title')} subtitle={t('topPlayers.subtitle')} />
          {players.length === 0 ? <EmptyState message={t('topPlayers.empty')} /> : <PlayerBoard players={players} />}
        </div>
        <div className="min-w-0 lg:col-span-5">
          <SectionHeading title={t('topTeams.title')} subtitle={t('topTeams.subtitle')} />
          {teams.length === 0 ? <EmptyState message={t('topTeams.empty')} /> : <TeamBoard teams={teams} />}
        </div>
      </div>
    </Section>
  );
}

/* 6 — Upcoming tournaments */
export async function TournamentsSection({ tournaments }: { tournaments: TournamentCardDto[] }) {
  const t = await getTranslations('home.tournaments');
  const locale = await getLocale();
  return (
    <Section id="tournaments" className="bg-surface-sunken">
      <SectionHeading id="tournaments-title" title={t('title')} subtitle={t('subtitle')} />
      {tournaments.length === 0 ? (
        <EmptyState message={t('empty')} icon={<Trophy className="size-6" aria-hidden />} />
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tournaments.slice(0, 6).map((tn) => {
            const fill = tn.maxParticipants ? Math.min(100, Math.round((tn.participants / tn.maxParticipants) * 100)) : 0;
            return (
              <li key={tn.id}>
                <Card className="group flex h-full flex-col overflow-hidden">
                  <div className="relative aspect-[16/9] overflow-hidden bg-surface-raised">
                    {tn.coverUrl ? (
                      <div className="h-full transition-transform duration-500 ease-out group-hover:scale-[1.03]">
                        <Photo src={tn.coverUrl} alt="" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
                      </div>
                    ) : null}
                    <span className="absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-sm bg-ink-950/75 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-cream backdrop-blur-sm">
                      <SportIcon icon={tn.sport.icon} className="size-3.5" />
                      {tn.sport.name}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="font-display text-2xl font-bold uppercase leading-tight tracking-tight text-fg">{tn.name}</h3>
                    <ul className="mt-3 space-y-1.5 text-sm text-muted">
                      <li className="flex items-center gap-2">
                        <CalendarDays className="size-4 shrink-0" aria-hidden />
                        {t('starts')} {formatDate(tn.startsAt, locale, { weekday: 'short', day: 'numeric', month: 'short' })}
                      </li>
                      {tn.venue || tn.city ? (
                        <li className="flex items-center gap-2">
                          <MapPin className="size-4 shrink-0" aria-hidden />
                          <span className="truncate">{[tn.venue, tn.city].filter(Boolean).join(', ')}</span>
                        </li>
                      ) : null}
                    </ul>
                    <div className="mt-auto pt-4">
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 text-muted">
                          <Users className="size-3.5" aria-hidden />
                          <span className="tabular">{t('spots', { count: tn.participants, max: tn.maxParticipants })}</span>
                        </span>
                        {tn.prizePool ? (
                          <span className="font-semibold text-gold">
                            {t('prize')}: <span dir="ltr">{tn.prizePool}</span>
                          </span>
                        ) : null}
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-raised" role="presentation">
                        <div className="h-full rounded-full bg-gradient-to-r from-rival-700 to-rival-500 rtl:bg-gradient-to-l" style={{ width: `${fill}%` }} />
                      </div>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

/* 7 — Featured player */
export async function FeaturedPlayerSection({ player }: { player: FeaturedPlayerDto | null }) {
  if (!player) return null;
  const t = await getTranslations('home.featured');
  const locale = await getLocale();
  const stats = [
    { label: t('rank'), value: player.stats.position ? `#${player.stats.position}` : t('unranked') },
    { label: t('points'), value: formatNumber(player.stats.points, locale) },
    { label: t('wins'), value: formatNumber(player.stats.wins, locale) },
    { label: t('winRate'), value: `${formatNumber(player.stats.winRate, locale)}%` },
  ];
  const photo = player.coverUrl ?? player.avatarUrl;
  return (
    <Section id="featured-player">
      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-line bg-surface lg:grid-cols-12">
        <div className="relative aspect-[4/3] bg-surface-raised lg:col-span-5 lg:aspect-auto lg:min-h-[28rem]">
          {photo ? <Photo src={photo} alt={player.fullName} sizes="(min-width: 1024px) 40vw, 100vw" /> : null}
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink-950/60 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-surface/0" />
          <span className="absolute start-4 top-4">
            <Badge tone="gold">{t('title')}</Badge>
          </span>
        </div>
        <div className="flex flex-col justify-center gap-6 p-6 md:p-10 lg:col-span-7">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-muted">
              {player.sport ? <SportIcon icon={player.sport.icon} className="size-4 text-accent-text" /> : null}
              {[player.sport?.name, player.team, player.city].filter(Boolean).join(' · ')}
            </p>
            <h2 id="featured-player-title" className="mt-3 font-display text-5xl font-extrabold uppercase leading-[0.9] tracking-tight text-fg md:text-6xl">
              {player.fullName}
            </h2>
            <p className="mt-2 text-sm text-muted">
              @{player.username} · <span className="tabular" dir="ltr">{player.rivalaId}</span>
            </p>
            {player.headline ? <p className="mt-5 max-w-lg border-s-2 border-accent ps-4 text-lg leading-relaxed text-fg/90">{player.headline}</p> : null}
          </div>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="bg-surface p-4">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">{s.label}</dt>
                <dd className="mt-1 font-display text-3xl font-bold leading-none tabular text-fg">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Section>
  );
}

/* 8 — Recent results */
export async function ResultsSection({ matches }: { matches: MatchCardDto[] }) {
  const t = await getTranslations('home');
  const locale = await getLocale();
  return (
    <Section id="results" className="bg-surface-sunken">
      <SectionHeading id="results-title" title={t('results.title')} subtitle={t('results.subtitle')} />
      {matches.length === 0 ? (
        <EmptyState message={t('results.empty')} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {matches.map((m) => (
            <li key={m.id}>
              <MatchCard match={m} liveLabel={t('live.live')} finalLabel={t('results.final')} meta={matchMeta(m, locale)} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* 9 — Featured venues */
export async function VenuesSection({ venues, sports }: { venues: VenueCardDto[]; sports: SportDto[] }) {
  const t = await getTranslations('home.venues');
  const iconFor = (name: string) => sports.find((s) => s.name === name || s.slug === name)?.icon ?? 'football';
  return (
    <Section id="venues">
      <SectionHeading id="venues-title" title={t('title')} subtitle={t('subtitle')} />
      {venues.length === 0 ? (
        <EmptyState message={t('empty')} icon={<MapPin className="size-6" aria-hidden />} />
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {venues.map((v) => (
            <li key={v.id}>
              <Card className="group h-full overflow-hidden">
                <div className="relative aspect-[4/3] overflow-hidden bg-surface-raised">
                  {v.coverUrl ? (
                    <div className="h-full transition-transform duration-500 ease-out group-hover:scale-[1.03]">
                      <Photo src={v.coverUrl} alt="" sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" />
                    </div>
                  ) : null}
                </div>
                <div className="p-4">
                  <h3 className="flex items-center gap-1.5 font-semibold text-fg">
                    <span className="truncate">{v.name}</span>
                    {v.verified ? <BadgeCheck className="size-4 shrink-0 text-away" aria-label={t('verified')} /> : null}
                  </h3>
                  {v.city ? (
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                      <MapPin className="size-3.5" aria-hidden />
                      {v.city}
                    </p>
                  ) : null}
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {v.sports.map((s) => (
                      <li key={s} className="inline-flex items-center gap-1 rounded-xs bg-fg/6 px-1.5 py-0.5 text-[11px] font-semibold text-muted">
                        <SportIcon icon={iconFor(s)} className="size-3" />
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* 10 — Latest news */
export async function NewsSection({ news }: { news: NewsCardDto[] }) {
  const t = await getTranslations('home.news');
  const locale = await getLocale();
  const [lead, ...rest] = news;
  return (
    <Section id="news" className="bg-surface-sunken">
      <SectionHeading id="news-title" title={t('title')} subtitle={t('subtitle')} />
      {!lead ? (
        <EmptyState message={t('empty')} />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <article className="group relative isolate flex min-h-[22rem] flex-col justify-end overflow-hidden rounded-lg border border-line p-6 text-cream lg:col-span-7 lg:min-h-[30rem]">
            {lead.coverUrl ? (
              <div className="absolute inset-0 -z-10 transition-transform duration-500 ease-out group-hover:scale-[1.03]">
                <Photo src={lead.coverUrl} alt="" sizes="(min-width: 1024px) 58vw, 100vw" />
              </div>
            ) : null}
            <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-ink-950 via-ink-950/70 to-transparent" />
            <Badge tone="accent" className="self-start bg-rival-500 text-white">
              {lead.category}
            </Badge>
            <h3 className="mt-3 max-w-xl font-display text-3xl font-bold uppercase leading-tight tracking-tight md:text-4xl">{lead.title}</h3>
            <p className="mt-2 max-w-xl text-cream/80">{lead.excerpt}</p>
            <p className="mt-4 text-xs text-cream/60">{formatDate(lead.publishedAt, locale)}</p>
          </article>
          <ul className="grid gap-4 lg:col-span-5">
            {rest.map((n) => (
              <li key={n.id}>
                <Card className="group flex h-full gap-4 overflow-hidden p-3">
                  <div className="relative aspect-square w-28 shrink-0 overflow-hidden rounded-md bg-surface-raised sm:w-32">
                    {n.coverUrl ? (
                      <div className="h-full transition-transform duration-500 ease-out group-hover:scale-[1.03]">
                        <Photo src={n.coverUrl} alt="" sizes="128px" />
                      </div>
                    ) : null}
                  </div>
                  <div className="min-w-0 py-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-accent-text">{n.category}</p>
                    <h3 className="mt-1 line-clamp-2 font-semibold leading-snug text-fg">{n.title}</h3>
                    <p className="mt-1 line-clamp-2 text-sm text-muted">{n.excerpt}</p>
                    <p className="mt-2 text-xs text-muted">{formatDate(n.publishedAt, locale)}</p>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

/* 11 — Platform statistics */
export async function StatsSection({ stats }: { stats: PlatformStatsDto }) {
  const t = await getTranslations('home.stats');
  const tiles = [
    { label: t('players'), value: stats.players },
    { label: t('teams'), value: stats.teams },
    { label: t('matches'), value: stats.completedMatches },
    { label: t('tournaments'), value: stats.activeTournaments },
    { label: t('sports'), value: stats.sports },
    { label: t('cities'), value: stats.cities },
  ];
  return (
    <section id="stats" aria-labelledby="stats-title" className="relative isolate overflow-hidden border-y border-line bg-ink-950 py-16 text-cream md:py-20">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(60%_120%_at_0%_0%,rgb(236_39_67/0.22),transparent_60%),radial-gradient(60%_120%_at_100%_100%,rgb(41_71_85/0.55),transparent_60%)]" />
      <div className="wrap">
        <h2 id="stats-title" className="font-display text-3xl font-bold uppercase tracking-tight md:text-4xl">
          {t('title')}
        </h2>
        <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3 lg:grid-cols-6">
          {tiles.map((tile) => (
            <div key={tile.label} className="border-s-2 border-rival-500/70 ps-4">
              <dd className="font-display text-5xl font-extrabold leading-none tabular md:text-6xl">
                <CountUp value={tile.value} />
              </dd>
              <dt className="mt-2 text-xs font-bold uppercase tracking-[0.16em] text-cream/65">{tile.label}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* 12 — Join CTA */
export async function JoinCta({ signedIn, image }: { signedIn: boolean; image: string | null }) {
  if (signedIn) return null;
  const t = await getTranslations('home.cta');
  return (
    <Section id="join">
      <div className="relative isolate overflow-hidden rounded-lg border border-rival-700/60 bg-rival-900 px-6 py-14 text-cream md:px-14 md:py-20">
        {image ? (
          <div aria-hidden className="absolute inset-0 -z-20 opacity-35 mix-blend-luminosity">
            <Photo src={image} alt="" sizes="100vw" />
          </div>
        ) : null}
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-rival-900 via-rival-900/85 to-steel-800/70 rtl:bg-gradient-to-l" />
        <div className="max-w-2xl">
          <h2 id="join-title" className="font-display text-4xl font-extrabold uppercase leading-[0.95] tracking-tight md:text-6xl">
            {t('title')}
          </h2>
          <p className="mt-4 max-w-lg text-lg text-cream/85">{t('body')}</p>
          <ButtonLink href="/register" size="lg" variant="inverse" className="mt-8">
            {t('button')}
          </ButtonLink>
        </div>
      </div>
    </Section>
  );
}
