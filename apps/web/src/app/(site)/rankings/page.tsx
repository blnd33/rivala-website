import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { RankingTableDto, SportDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { rankingsHref, type RankingsQuery } from '@/components/rankings/query';
import { RankingsTable } from '@/components/rankings/rankings-table';
import { ScopeSwitch } from '@/components/rankings/scope-switch';
import { SeasonPicker } from '@/components/rankings/season-picker';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { ApiError } from '@/lib/api-error';
import { apiGetPage, apiTry } from '@/lib/api.server';
import { cn } from '@/lib/cn';
import { one, requireFlag } from '@/lib/pages.server';

type Search = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 50;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('rankings');
  return { title: t('title'), description: t('subtitle') };
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? (value as T) : undefined;
}

export default async function RankingsPage({ searchParams }: { searchParams: Search }) {
  const settings = await requireFlag('module.rankings');
  const sp = await searchParams;
  const [t, tc, sports, seasons, countries, cities] = await Promise.all([
    getTranslations('rankings'),
    getTranslations('common'),
    apiTry<SportDto[]>('/sports'),
    apiTry<{ slug: string; name: string; status: string }[]>('/seasons'),
    apiTry<{ code: string; name: string }[]>('/countries'),
    apiTry<{ slug: string; name: string }[]>('/cities'),
  ]);
  const countryOptions = (countries ?? []).map((c) => ({
    value: c.code,
    label: c.name,
  }));
  const cityOptions = (cities ?? []).map((c) => ({
    value: c.slug,
    label: c.name,
  }));

  const heading = (
    <header className="mb-8 max-w-2xl">
      <h1 className="font-display text-5xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-6xl">{t('title')}</h1>
      <p className="mt-3 text-muted">{t('subtitle')}</p>
    </header>
  );
  if (!sports?.length) {
    return (
      <div className="wrap py-10 md:py-16">
        {heading}
        <EmptyState message={t('noSports')} />
      </div>
    );
  }

  const scope = pick(one(sp.scope), ['GLOBAL', 'COUNTRY', 'CITY'] as const) ?? 'GLOBAL';
  const query: RankingsQuery = {
    sport: one(sp.sport) ?? sports[0].slug,
    season: one(sp.season),
    scope: scope === 'GLOBAL' ? undefined : scope,
    // A country or city scope with no place named starts at the first one.
    ref: scope === 'GLOBAL' ? undefined : (one(sp.ref) ?? (scope === 'COUNTRY' ? countryOptions : cityOptions)[0]?.value),
    subject: pick(one(sp.subject), ['player', 'team'] as const),
    tab: one(sp.tab) === 'provisional' ? 'provisional' : undefined,
    page: Math.max(1, Number(one(sp.page)) || 1),
  };
  const provisional = query.tab === 'provisional';

  const qs = new URLSearchParams({
    sport: query.sport,
    scope,
    page: String(query.page),
    pageSize: String(PAGE_SIZE),
  });
  if (query.season) qs.set('season', query.season);
  if (query.ref) qs.set('ref', query.ref);
  if (query.subject) qs.set('subject', query.subject);
  if (provisional) qs.set('provisional', 'true');

  let result: Awaited<ReturnType<typeof apiGetPage<RankingTableDto>>>;
  try {
    result = await apiGetPage<RankingTableDto>(`/rankings?${qs}`);
  } catch (err) {
    // Unknown sport, season, country or city in the address.
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  }
  const table = result.data;
  const total = result.meta?.total ?? table.rows.length;
  const links = {
    players: !!settings.flags['module.players'],
    teams: !!settings.flags['module.teams'],
  };

  return (
    <div className="wrap py-10 md:py-16">
      {heading}

      <nav aria-label={t('sport')} className="no-scrollbar -mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {sports.map((s) => (
          <Link
            key={s.slug}
            href={rankingsHref(query, { sport: s.slug, subject: undefined })}
            aria-current={s.slug === query.sport ? 'page' : undefined}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors',
              s.slug === query.sport ? 'border-accent bg-accent text-white' : 'border-line text-muted hover:border-line-strong hover:text-fg',
            )}
          >
            <SportIcon icon={s.icon} className="size-3.5" />
            {s.name}
          </Link>
        ))}
      </nav>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <ScopeSwitch query={query} countries={countryOptions} cities={cityOptions} />
        <SeasonPicker query={query} seasons={seasons ?? []} />
      </div>

      <nav aria-label={t('tabs.label')} className="mb-4 flex gap-1 border-b border-line">
        {([undefined, 'provisional'] as const).map((tab) => (
          <Link
            key={tab ?? 'ranked'}
            href={rankingsHref(query, { tab })}
            aria-current={query.tab === tab ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition-colors',
              query.tab === tab ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg',
            )}
          >
            {t(tab ? 'tabs.provisional' : 'tabs.ranked')}
          </Link>
        ))}
      </nav>
      {provisional ? <p className="mb-4 text-sm text-muted">{t('provisionalNote')}</p> : null}

      <p className="sr-only" aria-live="polite">
        {t('summary', {
          sport: table.sport.name,
          place: table.ref?.name ?? t('scope.GLOBAL'),
          season: table.season?.name ?? '',
        })}
      </p>

      {!table.season ? (
        <EmptyState message={t('noSeason')} />
      ) : table.rows.length === 0 ? (
        <EmptyState message={provisional ? t('emptyProvisional') : t('empty')} />
      ) : (
        <RankingsTable rows={table.rows} sport={table.sport.slug} provisional={provisional} links={links} />
      )}

      <Pagination
        page={query.page ?? 1}
        pageSize={PAGE_SIZE}
        total={total}
        href={(p) => rankingsHref(query, { page: p })}
        labels={{
          previous: tc('previous'),
          next: tc('next'),
          page: tc('page', {
            page: query.page ?? 1,
            pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
          }),
        }}
      />
    </div>
  );
}
