import type { RankingTableDto } from '@rivala/shared';
import type { AdminSeason, RankingHistoryRow } from '@/components/admin/admin-types';
import { RankingHistoryTable } from '@/components/admin/ranking-history-table';
import { RankingsAdmin } from '@/components/admin/rankings-admin';
import type { AdminSport } from '@/components/admin/sports-manager';
import { Forbidden, PageHeader, pageHref } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { requireAdminModule } from '@/lib/admin.server';
import { apiGet, apiGetPage } from '@/lib/api.server';

export const metadata = { title: 'Rankings' };

type Search = { sport?: string; season?: string; tab?: string; q?: string; page?: string };

export default async function AdminRankingsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { allowed } = await requireAdminModule('rankings.write', 'module.rankings');
  if (!allowed) return <Forbidden />;
  const sp = await searchParams;
  const [allSports, allSeasons] = await Promise.all([apiGet<AdminSport[]>('/admin/sports'), apiGet<AdminSeason[]>('/admin/seasons')]);
  const sports = allSports.filter((s) => s.enabled && s.ranking);
  // Adjustments and rebuilds apply to the running season or to closed ones being corrected.
  const seasons = allSeasons.filter((s) => s.status === 'ACTIVE' || s.status === 'CLOSED');
  const header = (
    <PageHeader title="Rankings" description="Correct a ranking with a recorded reason, or rebuild a sport’s season after a rule change or a corrected result." />
  );
  if (sports.length === 0 || seasons.length === 0) {
    return (
      <>
        {header}
        <EmptyState message={sports.length === 0 ? 'No enabled sport has a ranking rule yet.' : 'No season has started yet. Activate one under Seasons.'} />
      </>
    );
  }

  const sport = sports.find((s) => s.slug === sp.sport) ?? sports[0];
  const season = seasons.find((s) => s.slug === sp.season) ?? seasons.find((s) => s.status === 'ACTIVE') ?? seasons[0];
  const provisional = sp.tab === 'provisional';
  const q = sp.q?.trim() || undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const filters = { sport: sport.slug, season: season.slug, tab: provisional ? 'provisional' : undefined, q };

  // A search looks through the first 100 rows of the table; otherwise the table is paged by 50.
  const pageSize = q ? 100 : 50;
  const tableQuery = new URLSearchParams({ sport: sport.slug, season: season.slug, page: String(q ? 1 : page), pageSize: String(pageSize) });
  if (provisional) tableQuery.set('provisional', 'true');
  const historyQuery = new URLSearchParams({ sportId: sport.id, seasonId: season.id, pageSize: '25' });
  if (q && /^RVL-\d+$/i.test(q)) historyQuery.set('player', q);
  const [table, history] = await Promise.all([
    apiGetPage<RankingTableDto>(`/rankings?${tableQuery}`),
    apiGetPage<RankingHistoryRow[]>(`/admin/rankings/history?${historyQuery}`),
  ]);
  const needle = q?.toLowerCase();
  const rows = needle
    ? table.data.rows.filter((r) =>
        r.player ? r.player.rivalaId.toLowerCase() === needle || r.player.fullName.toLowerCase().includes(needle) : r.team!.name.toLowerCase().includes(needle),
      )
    : table.data.rows;
  const total = table.meta?.total ?? rows.length;

  return (
    <>
      {header}
      <form className="mb-6 flex flex-wrap items-end gap-2" aria-label="Choose a table">
        <Select name="sport" defaultValue={sport.slug} className="w-48" aria-label="Sport">
          {sports.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select name="season" defaultValue={season.slug} className="w-48" aria-label="Season">
          {seasons.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
              {s.status === 'ACTIVE' ? ' (current)' : ' (closed)'}
            </option>
          ))}
        </Select>
        <Select name="tab" defaultValue={provisional ? 'provisional' : ''} className="w-40" aria-label="Table">
          <option value="">Ranked</option>
          <option value="provisional">Provisional</option>
        </Select>
        <Input name="q" defaultValue={q} placeholder="Name or Rivala ID" className="w-56 flex-1" aria-label="Find in table" />
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>

      <RankingsAdmin
        context={{ sport: { id: sport.id, name: sport.name }, season: { id: season.id, name: season.name } }}
        rows={rows}
        provisional={provisional}
      />
      {rows.length === 0 ? <EmptyState message={q ? 'Nobody in this table matches the search.' : 'Nobody is in this table yet.'} /> : null}
      {q ? null : (
        <Pagination
          page={page}
          pageSize={50}
          total={total}
          href={(n) => pageHref('/admin/rankings', filters, n)}
          labels={{ previous: 'Previous', next: 'Next', page: `Page ${page} of ${Math.max(1, Math.ceil(total / 50))}` }}
        />
      )}

      <section className="mt-12" aria-labelledby="history-title">
        <h2 id="history-title" className="mb-3 font-display text-2xl font-bold uppercase">
          Recent changes
        </h2>
        {history.data.length === 0 ? <EmptyState message="No ranking changes in this season yet." /> : <RankingHistoryTable rows={history.data} />}
      </section>
    </>
  );
}
