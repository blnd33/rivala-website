'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { formatDate } from '@/lib/format';
import { Table, Td, Th } from './ui';
import { useAction } from './use-action';

export type AdminUser = {
  id: string;
  username: string;
  email: string;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  fullName: string | null;
  avatarUrl: string | null;
  city: string | null;
  rivalaId: string | null;
  roles: { key: string; name: string }[];
  lastLoginAt: string | null;
  createdAt: string;
};

export function UsersTable({ users, canSuspend, selfId }: { users: AdminUser[]; canSuspend: boolean; selfId: string }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const { run, pending } = useAction();

  const selectable = users.filter((u) => u.status === 'ACTIVE' && u.id !== selfId);
  const allSelected = selectable.length > 0 && selectable.every((u) => selected.has(u.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function suspend() {
    const ids = [...selected];
    const done = await run(() => apiSend('POST', '/admin/users/bulk-suspend', { ids, reason: reason || undefined }), `${ids.length} user${ids.length === 1 ? '' : 's'} suspended`);
    if (done) {
      setSelected(new Set());
      setReason('');
    }
    setConfirm(false);
  }

  return (
    <>
      {canSuspend && selected.size > 0 ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent/40 bg-accent/8 px-4 py-2.5 text-sm">
          <span>
            <strong className="tabular">{selected.size}</strong> selected
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button variant="danger" size="sm" onClick={() => setConfirm(true)}>
              Suspend selected
            </Button>
          </div>
        </div>
      ) : null}
      <Table>
        <thead>
          <tr>
            {canSuspend ? (
              <Th className="w-10">
                <input
                  type="checkbox"
                  aria-label="Select all active users on this page"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((u) => u.id)))}
                  className="size-4 accent-[var(--accent)]"
                />
              </Th>
            ) : null}
            <Th>User</Th>
            <Th>Rivala ID</Th>
            <Th>Roles</Th>
            <Th>Status</Th>
            <Th>Joined</Th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="transition-colors hover:bg-fg/[0.03]">
              {canSuspend ? (
                <Td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${u.username}`}
                    disabled={u.status !== 'ACTIVE' || u.id === selfId}
                    checked={selected.has(u.id)}
                    onChange={() => toggle(u.id)}
                    className="size-4 accent-[var(--accent)] disabled:opacity-30"
                  />
                </Td>
              ) : null}
              <Td>
                <Link href={`/admin/users/${u.id}`} className="flex items-center gap-3 hover:underline">
                  <Avatar name={u.fullName ?? u.username} src={u.avatarUrl} size="xs" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{u.fullName ?? u.username}</span>
                    <span className="block truncate text-xs text-muted">
                      @{u.username} · {u.email}
                    </span>
                  </span>
                </Link>
              </Td>
              <Td className="tabular text-muted">{u.rivalaId ?? '—'}</Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  {u.roles.map((r) => (
                    <Badge key={r.key} tone={r.key === 'super_admin' ? 'accent' : 'neutral'}>
                      {r.name}
                    </Badge>
                  ))}
                </div>
              </Td>
              <Td>{u.status === 'ACTIVE' ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Suspended</Badge>}</Td>
              <Td className="whitespace-nowrap text-muted">{formatDate(u.createdAt, 'en')}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <ConfirmDialog
        open={confirm}
        title={`Suspend ${selected.size} user${selected.size === 1 ? '' : 's'}?`}
        destructive
        loading={pending}
        confirmLabel="Suspend"
        onCancel={() => setConfirm(false)}
        onConfirm={suspend}
        message={
          <div className="space-y-4">
            <p>Suspended users are signed out of every device and cannot sign in until restored.</p>
            <Field label="Reason (optional, kept in the audit log)" htmlFor="bulk-reason">
              <Input id="bulk-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
            </Field>
          </div>
        }
      />
    </>
  );
}
