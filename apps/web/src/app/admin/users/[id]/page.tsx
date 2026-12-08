import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { RoleEditor, SuspendControls } from '@/components/admin/user-actions';
import { Forbidden } from '@/components/admin/ui';
import type { AdminUser } from '@/components/admin/users-table';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { requireAdmin } from '@/lib/admin.server';
import { ApiError } from '@/lib/api-error';
import { apiGet } from '@/lib/api.server';
import { formatDate, formatDateTime } from '@/lib/format';

export const metadata = { title: 'User' };

type UserDetail = AdminUser & {
  dateOfBirth: string | null;
  activeSessions: number;
  suspendedReason: string | null;
  activity: { id: string; action: string; entity: string; createdAt: string }[];
};

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { me, can } = await requireAdmin();
  if (!can('users.read')) return <Forbidden />;
  const { id } = await params;
  const user = await apiGet<UserDetail>(`/admin/users/${id}`).catch((err) => {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  const roles = can('users.manage_roles') ? await apiGet<{ key: string; name: string; description: string | null }[]>('/admin/role-options').catch(() => []) : [];
  const name = user.fullName ?? user.username;

  const facts: [string, React.ReactNode][] = [
    ['Email', user.email],
    ['Phone', user.phone ?? '—'],
    ['City', user.city ?? '—'],
    ['Date of birth', user.dateOfBirth ? formatDate(user.dateOfBirth, 'en') : '—'],
    ['Joined', formatDate(user.createdAt, 'en')],
    ['Last sign-in', user.lastLoginAt ? formatDateTime(user.lastLoginAt, 'en') : 'Never'],
    ['Active sessions', user.activeSessions],
  ];

  return (
    <>
      <Link href="/admin/users" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> Users
      </Link>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={name} src={user.avatarUrl} size="lg" side={user.status === 'ACTIVE' ? 'home' : undefined} />
          <div>
            <h1 className="font-display text-4xl font-extrabold uppercase leading-none tracking-tight">{name}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
              @{user.username}
              {user.rivalaId ? <Badge tone="accent">{user.rivalaId}</Badge> : null}
              {user.status === 'ACTIVE' ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Suspended</Badge>}
            </p>
          </div>
        </div>
        {can('users.suspend') ? <SuspendControls userId={user.id} status={user.status} isSelf={user.id === me.id} /> : null}
      </div>
      {user.status === 'SUSPENDED' && user.suspendedReason ? (
        <p className="mb-6 rounded-md border border-danger/40 bg-danger/8 px-4 py-3 text-sm">Suspension reason: {user.suspendedReason}</p>
      ) : null}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Card className="p-5">
            <h2 className="mb-4 font-display text-xl font-bold uppercase tracking-tight">Profile</h2>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="mt-0.5 break-words text-fg">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 font-display text-xl font-bold uppercase tracking-tight">Roles</h2>
            <p className="mb-4 text-xs text-muted">Roles decide which admin pages and actions this user can reach.</p>
            {can('users.manage_roles') && roles.length ? (
              <RoleEditor userId={user.id} current={user.roles.map((r) => r.key)} roles={roles} canGrantSuper={me.roles.includes('super_admin')} />
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {user.roles.map((r) => (
                  <Badge key={r.key}>{r.name}</Badge>
                ))}
              </div>
            )}
          </Card>
        </div>
        <Card className="min-w-0 p-5 xl:col-span-5">
          <h2 className="mb-4 font-display text-xl font-bold uppercase tracking-tight">Recent activity</h2>
          {user.activity.length === 0 ? (
            <p className="text-sm text-muted">No recorded activity yet.</p>
          ) : (
            <ol className="space-y-3">
              {user.activity.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 border-b border-line/60 pb-3 text-sm last:border-0">
                  <span>
                    <span className="font-mono text-xs text-accent-text">{a.action}</span>
                    <span className="block text-xs text-muted">{a.entity}</span>
                  </span>
                  <time className="shrink-0 text-xs text-muted">{formatDateTime(a.createdAt, 'en')}</time>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}
