import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Plus } from 'lucide-react';
import type { SportDto, TeamCardDto } from '@rivala/shared';
import { TeamCard } from '@/components/teams/team-card';
import { ButtonLink } from '@/components/ui/button';
import { DirectoryFilters, directoryHref } from '@/components/ui/directory-filters';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { apiGetPage, apiTry } from '@/lib/api.server';
import { one, requireFlag } from '@/lib/pages.server';
import { getMe } from '@/lib/site';

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('teams');
  return { title: t('title'), description: t('subtitle') };
}

export default async function TeamsPage({ searchParams }: { searchParams: Search }) {
  await requireFlag('module.teams');
  const sp = await searchParams;
  const filters = { q: one(sp.q), sport: one(sp.sport), city: one(sp.city) };
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const pageSize = 24;
  const [t, tc, list, sports, cities, me] = await Promise.all([
    getTranslations('teams'),
    getTranslations('common'),
    apiGetPage<TeamCardDto[]>(directoryHref('/teams', { ...filters, page, pageSize })),
    apiTry<SportDto[]>('/sports'),
    apiTry<{ slug: string; name: string }[]>('/cities'),
    getMe(),
  ]);
  const total = list.meta?.total ?? list.data.length;

  return (
    <div className="wrap py-10 md:py-16">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-5xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-6xl">{t('title')}</h1>
          <p className="mt-3 text-muted">{t('subtitle')}</p>
        </div>
        {me?.rivalaId ? (
          <ButtonLink href="/teams/new">
            <Plus className="size-4" aria-hidden />
            {t('new')}
          </ButtonLink>
        ) : null}
      </header>
      <DirectoryFilters
        action="/teams"
        {...filters}
        searchLabel={t('search')}
        sports={(sports ?? []).filter((s) => s.type === 'TEAM').map((s) => ({ value: s.slug, label: s.name }))}
        cities={(cities ?? []).map((c) => ({ value: c.slug, label: c.name }))}
      />
      {list.data.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.data.map((team) => (
            <li key={team.id}>
              <TeamCard team={team} />
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        href={(p) => directoryHref('/teams', { ...filters, page: p })}
        labels={{ previous: tc('previous'), next: tc('next'), page: tc('page', { page, pages: Math.max(1, Math.ceil(total / pageSize)) }) }}
      />
    </div>
  );
}
