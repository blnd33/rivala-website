'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { useAction } from './use-action';

export function SuspendControls({ userId, status, isSelf }: { userId: string; status: 'ACTIVE' | 'SUSPENDED'; isSelf: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const { run, pending } = useAction();

  if (status === 'SUSPENDED') {
    return (
      <>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Restore account
        </Button>
        <ConfirmDialog
          open={open}
          title="Restore this account?"
          message="The user will be able to sign in again."
          confirmLabel="Restore"
          loading={pending}
          onCancel={() => setOpen(false)}
          onConfirm={async () => {
            await run(() => apiSend('POST', `/admin/users/${userId}/restore`), 'Account restored');
            setOpen(false);
          }}
        />
      </>
    );
  }

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)} disabled={isSelf} title={isSelf ? 'You cannot suspend your own account' : undefined}>
        Suspend account
      </Button>
      <ConfirmDialog
        open={open}
        title="Suspend this account?"
        destructive
        confirmLabel="Suspend"
        loading={pending}
        onCancel={() => setOpen(false)}
        onConfirm={async () => {
          await run(() => apiSend('POST', `/admin/users/${userId}/suspend`, { reason: reason || undefined }), 'Account suspended');
          setOpen(false);
        }}
        message={
          <div className="space-y-4">
            <p>The user is signed out of every device immediately and cannot sign in until restored.</p>
            <Field label="Reason (optional, kept in the audit log)" htmlFor="suspend-reason">
              <Input id="suspend-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
            </Field>
          </div>
        }
      />
    </>
  );
}

export function RoleEditor({ userId, current, roles, canGrantSuper }: { userId: string; current: string[]; roles: { key: string; name: string; description: string | null }[]; canGrantSuper: boolean }) {
  const [selected, setSelected] = useState<Set<string>>(new Set(current));
  const [confirm, setConfirm] = useState(false);
  const { run, pending } = useAction();
  const changed = selected.size !== current.length || current.some((r) => !selected.has(r));

  return (
    <div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {roles.map((r) => {
          const locked = r.key === 'super_admin' && !canGrantSuper;
          return (
            <li key={r.key}>
              <label className={`flex h-full cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 text-sm transition-colors ${selected.has(r.key) ? 'border-accent/60 bg-accent/8' : 'border-line hover:border-line-strong'} ${locked ? 'cursor-not-allowed opacity-50' : ''}`}>
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[var(--accent)]"
                  checked={selected.has(r.key)}
                  disabled={locked}
                  onChange={() =>
                    setSelected((s) => {
                      const next = new Set(s);
                      if (next.has(r.key)) next.delete(r.key);
                      else next.add(r.key);
                      return next;
                    })
                  }
                />
                <span>
                  <span className="block font-semibold text-fg">{r.name}</span>
                  {r.description ? <span className="block text-xs text-muted">{r.description}</span> : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex items-center gap-3">
        <Button disabled={!changed || selected.size === 0} onClick={() => setConfirm(true)}>
          Save roles
        </Button>
        {selected.size === 0 ? <p className="text-xs text-danger">Keep at least one role.</p> : null}
      </div>
      <ConfirmDialog
        open={confirm}
        title="Change this user's roles?"
        message={`The user will have: ${[...selected].join(', ')}. Their permissions change on their next request.`}
        confirmLabel="Save roles"
        loading={pending}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          await run(() => apiSend('PATCH', `/admin/users/${userId}/roles`, { roles: [...selected] }), 'Roles updated');
          setConfirm(false);
        }}
      />
    </div>
  );
}
