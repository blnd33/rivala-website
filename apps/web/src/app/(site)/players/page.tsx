import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { PlayerCardDto, SportDto } from '@rivala/shared';
import { PlayerCard } from '@/components/players/player-card';
import { DirectoryFilters, directoryHref } from '@/components/ui/directory-filters';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { apiGetPage, apiTry } from '@/lib/api.server';
import { one, requireFlag } from '@/lib/pages.server';

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('players');
  return { title: t('title'), description: t('subtitle') };
}

export default async function PlayersPage({ searchParams }: { searchParams: Search }) {
  await requireFlag('module.players');
  const sp = await searchParams;
  const filters = { q: one(sp.q), sport: one(sp.sport), city: one(sp.city) };
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const pageSize = 24;
  const [t, tc, list, sports, cities] = await Promise.all([
    getTranslations('players'),
    getTranslations('common'),
    apiGetPage<PlayerCardDto[]>(directoryHref('/players', { ...filters, page, pageSize })),
    apiTry<SportDto[]>('/sports'),
    apiTry<{ slug: string; name: string }[]>('/cities'),
  ]);
  const total = list.meta?.total ?? list.data.length;

  return (
    <div className="wrap py-10 md:py-16">
      <header className="mb-8 max-w-2xl">
        <h1 className="font-display text-5xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-6xl">{t('title')}</h1>
        <p className="mt-3 text-muted">{t('subtitle')}</p>
      </header>
      <DirectoryFilters
        action="/players"
        {...filters}
        searchLabel={t('search')}
        sports={(sports ?? []).map((s) => ({ value: s.slug, label: s.name }))}
        cities={(cities ?? []).map((c) => ({ value: c.slug, label: c.name }))}
      />
      <p className="mb-4 text-sm text-muted" aria-live="polite">
        {t('count', { count: total })}
      </p>
      {list.data.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.data.map((p) => (
            <li key={p.id}>
              <PlayerCard player={p} />
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        href={(p) => directoryHref('/players', { ...filters, page: p })}
        labels={{ previous: tc('previous'), next: tc('next'), page: tc('page', { page, pages: Math.max(1, Math.ceil(total / pageSize)) }) }}
      />
    </div>
  );
}
