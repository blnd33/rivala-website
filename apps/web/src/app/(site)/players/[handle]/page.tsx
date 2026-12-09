import type { Metadata } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import { CalendarDays, MapPin, Users } from 'lucide-react';
import type { PlayerSportDetailDto, PublicPlayerDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { MatchCard, matchMeta } from '@/components/home/match-card';
import { FollowButton } from '@/components/players/follow-button';
import { RankingBadges } from '@/components/players/ranking-badges';
import { RatingChart } from '@/components/players/rating-chart';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { apiTry } from '@/lib/api.server';
import { cn } from '@/lib/cn';
import { formatDate, formatNumber } from '@/lib/format';
import { apiOr404, one, requireFlag } from '@/lib/pages.server';
import { getMe } from '@/lib/site';

type Params = Promise<{ handle: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

const loadPlayer = cache((handle: string) => apiOr404<PublicPlayerDto>(`/players/${encodeURIComponent(handle)}`));

function pickSport(player: PublicPlayerDto, wanted?: string) {
  return player.sports.find((s) => s.sport.slug === wanted) ?? player.sports[0] ?? null;
}

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const settings = await requireFlag('module.players');
  const { handle } = await params;
  const player = await loadPlayer(handle);
  const sport = pickSport(player, one((await searchParams).sport));
  const [t, locale] = await Promise.all([getTranslations('players'), getLocale()]);
  const title = `${player.fullName} (${player.rivalaId})`;
  const description = player.headline ?? t('metaDescription', { name: player.fullName, brand: settings.branding.name });
  // Crawlers send no cookies, so the card's language travels in the URL.
  const image = sport ? `/players/${player.handle}/card/${sport.sport.slug}?locale=${locale}` : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/players/${player.handle}` },
    openGraph: { title, description, type: 'profile', ...(image ? { images: [{ url: image, width: 1200, height: 630 }] } : {}) },
    twitter: { card: image ? 'summary_large_image' : 'summary', title, description, ...(image ? { images: [image] } : {}) },
  };
}

export default async function PlayerPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const settings = await requireFlag('module.players');
  const { handle } = await params;
  const player = await loadPlayer(handle);
  const current = pickSport(player, one((await searchParams).sport));
  const [t, tc, th, locale, me, detail] = await Promise.all([
    getTranslations('players'),
    getTranslations('common'),
    getTranslations('home'),
    getLocale(),
    getMe(),
    current ? apiTry<PlayerSportDetailDto>(`/players/${player.handle}/sports/${current.sport.slug}`) : Promise.resolve(null),
  ]);
  const teamsOn = Boolean(settings.flags['module.teams']);
  const activeTeams = player.teams.filter((m) => !m.leftAt);
  const pastTeams = player.teams.filter((m) => m.leftAt);

  return (
    <div>
      {/* Cover + identity */}
      <section className="relative isolate overflow-hidden bg-ink-950 text-cream">
        {player.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={player.coverUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover opacity-50" />
        ) : (
          <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_20%_20%,rgb(225_29_72/0.35),transparent_55%)]" />
        )}
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-ink-950 via-ink-950/60 to-transparent" />
        <div className="wrap flex flex-col gap-6 pb-8 pt-24 md:flex-row md:items-end md:pt-36">
          <Avatar name={player.fullName} src={player.avatarUrl} size="xl" side="home" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">
                <span dir="ltr">{player.rivalaId}</span>
              </Badge>
              <span className="text-sm text-cream/70" dir="ltr">
                @{player.handle}
              </span>
            </div>
            <h1 className="mt-2 font-display text-5xl font-extrabold uppercase leading-none tracking-tight md:text-7xl">{player.fullName}</h1>
            {player.headline ? (
              <p dir="auto" className="mt-2 text-lg text-cream/85">
                {player.headline}
              </p>
            ) : null}
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-cream/75">
              {player.city ? (
                <li className="flex items-center gap-1.5">
                  <MapPin className="size-4" aria-hidden />
                  {[player.city, player.country].filter(Boolean).join(', ')}
                </li>
              ) : null}
              {player.age !== undefined ? <li>{t('age', { age: player.age })}</li> : null}
              {player.followers !== undefined ? (
                <li className="flex items-center gap-1.5">
                  <Users className="size-4" aria-hidden />
                  {t('followers', { count: player.followers })}
                </li>
              ) : null}
              <li className="flex items-center gap-1.5">
                <CalendarDays className="size-4" aria-hidden />
                {t('joined', { date: formatDate(player.joinedAt, locale, { month: 'long', year: 'numeric' }) })}
              </li>
            </ul>
          </div>
          <div className="flex gap-2">
            {player.viewer.isSelf ? (
              <ButtonLink href="/account/profile" variant="on-photo" size="sm">
                {t('editProfile')}
              </ButtonLink>
            ) : (
              <FollowButton handle={player.handle} following={player.viewer.following} signedIn={Boolean(me)} />
            )}
            {current ? (
              <ButtonLink href={`/players/${player.handle}/card/${current.sport.slug}`} variant="on-photo" size="sm" target="_blank" rel="noopener">
                {t('shareCard')}
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </section>

      <div className="wrap grid grid-cols-1 gap-8 py-10 lg:grid-cols-12">
        <div className="min-w-0 space-y-8 lg:col-span-8">
          {player.sports.length === 0 ? (
            <EmptyState message={t('noSports')} />
          ) : (
            <>
              <nav aria-label={t('sportsLabel')} className="no-scrollbar flex gap-1.5 overflow-x-auto">
                {player.sports.map((s) => {
                  const active = s.sport.slug === current?.sport.slug;
                  return (
                    <Link
                      key={s.sport.slug}
                      href={`/players/${player.handle}?sport=${s.sport.slug}`}
                      scroll={false}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors',
                        active ? 'border-accent bg-accent text-white' : 'border-line text-muted hover:border-line-strong hover:text-fg',
                      )}
                    >
                      <SportIcon icon={s.sport.icon} className="size-3.5" />
                      {s.sport.name}
                      {s.isPrimary ? <span className="sr-only">({t('primary')})</span> : null}
                    </Link>
                  );
                })}
              </nav>

              {detail ? (
                <>
                  <section aria-labelledby="standing">
                    <h2 id="standing" className="mb-4 font-display text-2xl font-bold uppercase tracking-tight text-fg">
                      {t('standing')} {detail.season ? <span className="text-muted">· {detail.season.name}</span> : null}
                    </h2>
                    <RankingBadges rankings={detail.rankings} />
                  </section>
                  <Card className="p-5">
                    <h2 className="mb-4 font-display text-2xl font-bold uppercase tracking-tight text-fg">{t('rating')}</h2>
                    <RatingChart history={detail.history} />
                  </Card>
                  {detail.stats.length ? (
                    <section aria-labelledby="stats">
                      <h2 id="stats" className="mb-4 font-display text-2xl font-bold uppercase tracking-tight text-fg">
                        {t('stats')}
                      </h2>
                      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {detail.stats.map((s) => (
                          <div key={s.key} className="rounded-lg border border-line bg-surface p-4">
                            <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">{s.label}</dt>
                            <dd className="mt-1 font-display text-3xl font-bold tabular text-fg">
                              {formatNumber(s.value, locale)}
                              {s.unit ? <span className="ms-1 text-sm text-muted">{s.unit}</span> : null}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ) : null}
                  <section aria-labelledby="results">
                    <h2 id="results" className="mb-4 font-display text-2xl font-bold uppercase tracking-tight text-fg">
                      {t('recentResults')}
                    </h2>
                    {detail.recentResults.length === 0 ? (
                      <EmptyState message={t('noResults')} />
                    ) : (
                      <ul className="grid gap-3 sm:grid-cols-2">
                        {detail.recentResults.map((m) => (
                          <li key={m.id} className="min-w-0">
                            <MatchCard match={m} liveLabel={th('live.live')} finalLabel={th('results.final')} meta={matchMeta(m, locale)} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              ) : null}
            </>
          )}
        </div>

        <aside className="min-w-0 space-y-6 lg:col-span-4">
          {player.bio ? (
            <Card className="p-5">
              <h2 className="mb-2 font-display text-xl font-bold uppercase text-fg">{t('about')}</h2>
              <p dir="auto" className="whitespace-pre-line text-sm leading-relaxed text-muted">
                {player.bio}
              </p>
            </Card>
          ) : null}
          {current && current.details.length ? (
            <Card className="p-5">
              <h2 className="mb-3 font-display text-xl font-bold uppercase text-fg">{current.sport.name}</h2>
              <dl className="space-y-2 text-sm">
                {current.details.map((d) => (
                  <div key={d.key} className="flex justify-between gap-4">
                    <dt className="text-muted">{d.label}</dt>
                    <dd dir="auto" className="font-medium text-fg">
                      {d.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}
          <Card className="p-5">
            <h2 className="mb-3 font-display text-xl font-bold uppercase text-fg">{t('teams')}</h2>
            {activeTeams.length === 0 && pastTeams.length === 0 ? <p className="text-sm text-muted">{t('noTeams')}</p> : null}
            <ul className="space-y-3">
              {[...activeTeams, ...pastTeams].map((m) => {
                const body = (
                  <>
                    <Avatar name={m.team.name} src={m.team.logoUrl} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-fg">{m.team.name}</p>
                      <p className="truncate text-xs text-muted">
                        {[m.sport.name, t(`role.${m.role}`), m.number !== null ? `#${m.number}` : null, m.leftAt ? t('former') : null].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </>
                );
                return (
                  <li key={`${m.team.slug}-${m.joinedAt}`} className={cn(m.leftAt && 'opacity-70')}>
                    {teamsOn && !m.team.archived ? (
                      <Link href={`/teams/${m.team.slug}`} className="flex items-center gap-3 hover:underline">
                        {body}
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
          <ButtonLink href="/players" variant="ghost" size="sm">
            {tc('back')}
          </ButtonLink>
        </aside>
      </div>
    </div>
  );
}
