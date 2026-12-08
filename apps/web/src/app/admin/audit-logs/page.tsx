import Link from 'next/link';
import { Forbidden, PageHeader, Table, Td, Th, pageHref } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { requireAdmin } from '@/lib/admin.server';
import { apiGetPage } from '@/lib/api.server';
import { formatDateTime } from '@/lib/format';

export const metadata = { title: 'Audit logs' };

type Entry = {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  createdAt: string;
  actor: { id: string; username: string } | null;
};
type Search = { action?: string; entity?: string; from?: string; to?: string; page?: string };

const ENTITIES = ['User', 'Role', 'Sport', 'Country', 'City', 'PlatformSetting', 'FeatureFlag', 'Session'];
const PAGE_SIZE = 30;

function Json({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined) return null;
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-muted">{label}</p>
      <pre className="max-h-72 overflow-auto rounded-md bg-surface-sunken p-3 font-mono text-[11px] leading-relaxed text-fg">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

export default async function AuditLogsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { can } = await requireAdmin();
  if (!can('audit.read')) return <Forbidden />;
  const sp = await searchParams;
  const filters = {
    action: sp.action?.trim() || undefined,
    entity: sp.entity || undefined,
    from: sp.from || undefined,
    to: sp.to || undefined,
  };
  const page = Math.max(1, Number(sp.page) || 1);
  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (filters.action) query.set('action', filters.action);
  if (filters.entity) query.set('entity', filters.entity);
  if (filters.from) query.set('from', new Date(`${filters.from}T00:00:00`).toISOString());
  if (filters.to) query.set('to', new Date(`${filters.to}T23:59:59.999`).toISOString());

  const list = await apiGetPage<Entry[]>(`/admin/audit-logs?${query}`);
  const total = list.meta?.total ?? list.data.length;

  return (
    <>
      <PageHeader title="Audit logs" description={`Every change made in the admin and every sensitive account event. ${total} entr${total === 1 ? 'y' : 'ies'} match.`} />
      <form className="mb-4 flex flex-wrap items-end gap-2" role="search">
        <Input name="action" defaultValue={filters.action} placeholder="Action, e.g. user.suspend" className="w-56 font-mono text-xs" aria-label="Action starts with" />
        <Select name="entity" defaultValue={filters.entity ?? ''} className="w-44" aria-label="Record type">
          <option value="">Any record</option>
          {ENTITIES.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-xs text-muted">
          From
          <Input type="date" name="from" defaultValue={filters.from} className="w-40" />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted">
          To
          <Input type="date" name="to" defaultValue={filters.to} className="w-40" />
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        {filters.action || filters.entity || filters.from || filters.to ? (
          <Link href="/admin/audit-logs" className="px-2 text-sm text-muted hover:text-fg">
            Clear
          </Link>
        ) : null}
      </form>

      {list.data.length === 0 ? (
        <EmptyState message="No entries match these filters." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th className="w-44">When</Th>
              <Th>Action</Th>
              <Th>Record</Th>
              <Th>By</Th>
              <Th>IP</Th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((e) => (
              <tr key={e.id} className="align-top">
                <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(e.createdAt, 'en')}</Td>
                <Td>
                  <details className="group">
                    <summary className="cursor-pointer list-none font-mono text-xs text-accent-text marker:hidden">
                      {e.action}
                      {e.before !== null || e.after !== null ? <span className="ms-2 text-muted group-open:hidden">details</span> : null}
                    </summary>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <Json label="Before" value={e.before} />
                      <Json label="After" value={e.after} />
                    </div>
                  </details>
                </Td>
                <Td className="text-xs">
                  {e.entity}
                  {e.entityId ? (
                    e.entity === 'User' ? (
                      <Link href={`/admin/users/${e.entityId}`} className="block font-mono text-muted hover:text-fg">
                        {e.entityId.slice(0, 8)}
                      </Link>
                    ) : (
                      <span className="block font-mono text-muted">{e.entityId.length > 20 ? e.entityId.slice(0, 8) : e.entityId}</span>
                    )
                  ) : null}
                </Td>
                <Td className="text-xs">
                  {e.actor ? (
                    <Link href={`/admin/users/${e.actor.id}`} className="hover:text-accent-text">
                      @{e.actor.username}
                    </Link>
                  ) : (
                    <span className="text-muted">System</span>
                  )}
                </Td>
                <Td className="font-mono text-xs text-muted">{e.ip ?? '—'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        href={(p) => pageHref('/admin/audit-logs', filters, p)}
        labels={{ previous: 'Previous', next: 'Next', page: `Page ${page} of ${Math.max(1, Math.ceil(total / PAGE_SIZE))}` }}
      />
    </>
  );
}
