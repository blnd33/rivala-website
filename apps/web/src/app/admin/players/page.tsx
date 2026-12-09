import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Search } from 'lucide-react';
import type { AdminPlayerRow } from '@/components/admin/admin-types';
import { Forbidden, PageHeader, StatusDot, Table, Td, Th, pageHref } from '@/components/admin/ui';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { requireAdminModule } from '@/lib/admin.server';
import { apiGetPage } from '@/lib/api.server';
import { formatDate } from '@/lib/format';

export const metadata = { title: 'Players' };

export default async function AdminPlayersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { allowed } = await requireAdminModule('players.write', 'module.players');
  if (!allowed) return <Forbidden />;
  const sp = await searchParams;
  const q = sp.q?.trim() || undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const query = new URLSearchParams({ page: String(page), pageSize: '20' });
  if (q) query.set('q', q);
  const list = await apiGetPage<AdminPlayerRow[]>(`/admin/players?${query}`);
  const total = list.meta?.total ?? list.data.length;
  if (page > 1 && list.data.length === 0 && total > 0) notFound();

  return (
    <>
      <PageHeader title="Players" description={`${total} player${total === 1 ? '' : 's'}${q ? ' match this search' : ''}. Every account gets a player record and a Rivala ID.`} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Name, username, email or Rivala ID" className="ps-9" aria-label="Search players" />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {list.data.length === 0 ? (
        <EmptyState message="No players match this search." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Player</Th>
              <Th>Rivala ID</Th>
              <Th>City</Th>
              <Th className="text-right">Sports</Th>
              <Th className="text-right">Teams</Th>
              <Th>Account</Th>
              <Th>Joined</Th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((p) => (
              <tr key={p.id} className="transition-colors hover:bg-fg/[0.03]">
                <Td>
                  <Link href={`/admin/players/${p.id}`} className="flex items-center gap-3 hover:underline">
                    <Avatar name={p.fullName} src={p.avatarUrl} size="xs" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        {p.fullName}
                        {p.isDemo ? (
                          <Badge tone="gold" className="ms-2 align-middle">
                            Demo
                          </Badge>
                        ) : null}
                      </span>
                      <span className="block truncate text-xs text-muted">{p.username ? `@${p.username} · ${p.email}` : 'No account'}</span>
                    </span>
                  </Link>
                </Td>
                <Td className="tabular text-muted">{p.rivalaId}</Td>
                <Td className="text-muted">{p.city ?? '—'}</Td>
                <Td className="text-right tabular">{p.sports}</Td>
                <Td className="text-right tabular">{p.teams}</Td>
                <Td>{p.status ? <StatusDot ok={p.status === 'ACTIVE'} label={p.status === 'ACTIVE' ? 'Active' : 'Suspended'} /> : '—'}</Td>
                <Td className="text-muted">{formatDate(p.createdAt, 'en')}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination
        page={page}
        pageSize={20}
        total={total}
        href={(n) => pageHref('/admin/players', { q }, n)}
        labels={{ previous: 'Previous', next: 'Next', page: `Page ${page} of ${Math.max(1, Math.ceil(total / 20))}` }}
      />
    </>
  );
}
