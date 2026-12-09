import Link from 'next/link';
import { Search } from 'lucide-react';
import type { SportDto } from '@rivala/shared';
import type { AdminTeamRow } from '@/components/admin/admin-types';
import { TeamMemberAdd } from '@/components/admin/team-member-add';
import { Forbidden, PageHeader, Table, Td, Th, pageHref } from '@/components/admin/ui';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { requireAdminModule } from '@/lib/admin.server';
import { apiGetPage, apiTry } from '@/lib/api.server';
import { formatDate } from '@/lib/format';

export const metadata = { title: 'Teams' };

export default async function AdminTeamsPage({ searchParams }: { searchParams: Promise<{ q?: string; sport?: string; page?: string }> }) {
  const { allowed, can, flags } = await requireAdminModule('teams.write', 'module.teams');
  if (!allowed) return <Forbidden />;
  const sp = await searchParams;
  const filters = { q: sp.q?.trim() || undefined, sport: sp.sport || undefined };
  const page = Math.max(1, Number(sp.page) || 1);
  const query = new URLSearchParams({ page: String(page), pageSize: '20' });
  for (const [k, v] of Object.entries(filters)) if (v) query.set(k, v);
  const [list, sports] = await Promise.all([apiGetPage<AdminTeamRow[]>(`/admin/teams?${query}`), apiTry<SportDto[]>('/sports')]);
  const total = list.meta?.total ?? list.data.length;
  const teamSports = (sports ?? []).filter((s) => s.type === 'TEAM');

  return (
    <>
      <PageHeader title="Teams" description={`${total} team${total === 1 ? '' : 's'}${filters.q || filters.sport ? ' match these filters' : ''}. Captains run their own rosters; add a player here to step in.`} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input name="q" defaultValue={filters.q} placeholder="Team name" className="ps-9" aria-label="Search teams" />
        </div>
        <Select name="sport" defaultValue={filters.sport ?? ''} className="w-48" aria-label="Sport">
          <option value="">Any sport</option>
          {teamSports.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>
      {list.data.length === 0 ? (
        <EmptyState message="No teams match these filters." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Team</Th>
              <Th>Sport</Th>
              <Th>City</Th>
              <Th>Captain</Th>
              <Th className="text-right">Players</Th>
              <Th>Created</Th>
              <Th className="w-14">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((t) => (
              <tr key={t.id} className="transition-colors hover:bg-fg/[0.03]">
                <Td>
                  <a href={`/teams/${t.slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 hover:underline">
                    <Avatar name={t.name} src={t.logoUrl} size="xs" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        {t.name}
                        {t.archived ? (
                          <Badge className="ms-2 align-middle">Archived</Badge>
                        ) : null}
                        {t.isDemo ? (
                          <Badge tone="gold" className="ms-2 align-middle">
                            Demo
                          </Badge>
                        ) : null}
                      </span>
                      <span className="block truncate text-xs text-muted">/{t.slug}</span>
                    </span>
                  </a>
                </Td>
                <Td className="text-muted">{t.sport.name}</Td>
                <Td className="text-muted">{t.city ?? '—'}</Td>
                <Td>
                  {t.captain ? (
                    can('players.write') && flags['module.players'] ? (
                      <Link href={`/admin/players/${t.captain.id}`} className="hover:underline">
                        {t.captain.fullName}
                      </Link>
                    ) : (
                      t.captain.fullName
                    )
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </Td>
                <Td className="text-right tabular">{t.members}</Td>
                <Td className="text-muted">{formatDate(t.createdAt, 'en')}</Td>
                <Td>{t.archived ? null : <TeamMemberAdd team={{ id: t.id, name: t.name, sport: t.sport.name }} />}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination
        page={page}
        pageSize={20}
        total={total}
        href={(n) => pageHref('/admin/teams', filters, n)}
        labels={{ previous: 'Previous', next: 'Next', page: `Page ${page} of ${Math.max(1, Math.ceil(total / 20))}` }}
      />
    </>
  );
}
