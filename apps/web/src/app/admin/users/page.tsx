import { Download, Search } from 'lucide-react';
import { Forbidden, PageHeader, pageHref } from '@/components/admin/ui';
import { UsersTable, type AdminUser } from '@/components/admin/users-table';
import { buttonClass, Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet, apiGetPage } from '@/lib/api.server';

export const metadata = { title: 'Users' };

type Search = { q?: string; status?: string; role?: string; page?: string };

export default async function UsersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { me, can } = await requireAdmin();
  if (!can('users.read')) return <Forbidden />;
  const sp = await searchParams;
  const filters = { q: sp.q?.trim() || undefined, status: sp.status || undefined, role: sp.role || undefined };
  const page = Math.max(1, Number(sp.page) || 1);
  const query = new URLSearchParams({ page: String(page), pageSize: '20' });
  for (const [k, v] of Object.entries(filters)) if (v) query.set(k, v);

  const [list, roles] = await Promise.all([
    apiGetPage<AdminUser[]>(`/admin/users?${query}`),
    can('users.manage_roles') ? apiGet<{ key: string; name: string }[]>('/admin/role-options') : Promise.resolve([]),
  ]);
  const total = list.meta?.total ?? list.data.length;
  const exportQuery = new URLSearchParams(Object.entries(filters).filter((e): e is [string, string] => Boolean(e[1])));

  return (
    <>
      <PageHeader
        title="Users"
        description={`${total} account${total === 1 ? '' : 's'}${filters.q || filters.status || filters.role ? ' match these filters' : ''}.`}
        actions={
          can('users.export') ? (
            <a href={`/api/v1/admin/users/export.csv?${exportQuery}`} className={buttonClass('outline', 'md')} download>
              <Download className="size-4" aria-hidden />
              Export CSV
            </a>
          ) : null
        }
      />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input name="q" defaultValue={filters.q} placeholder="Name, username, email, phone or Rivala ID" className="ps-9" aria-label="Search users" />
        </div>
        <Select name="status" defaultValue={filters.status ?? ''} className="w-40" aria-label="Status">
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </Select>
        {roles.length ? (
          <Select name="role" defaultValue={filters.role ?? ''} className="w-48" aria-label="Role">
            <option value="">Any role</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>
      {list.data.length === 0 ? (
        <EmptyState message="No users match these filters." />
      ) : (
        <UsersTable users={list.data} canSuspend={can('users.suspend')} selfId={me.id} />
      )}
      <Pagination
        page={page}
        pageSize={20}
        total={total}
        href={(p) => pageHref('/admin/users', filters, p)}
        labels={{ previous: 'Previous', next: 'Next', page: `Page ${page} of ${Math.max(1, Math.ceil(total / 20))}` }}
      />
    </>
  );
}
