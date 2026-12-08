'use client';
import { useMemo, useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { cn } from '@/lib/cn';
import { useAction } from './use-action';

export type RoleRow = { id: string; key: string; name: string; description: string | null; isSystem: boolean; userCount: number; permissions: string[] };
export type PermissionRow = { key: string; module: string; description: string };

export function RolesManager({ roles, permissions }: { roles: RoleRow[]; permissions: PermissionRow[] }) {
  const [activeId, setActiveId] = useState(roles[0]?.id ?? '');
  const active = roles.find((r) => r.id === activeId) ?? roles[0];
  const [draft, setDraft] = useState<Set<string>>(new Set(active?.permissions));
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const save = useAction();
  const remove = useAction();

  const modules = useMemo(() => {
    const map = new Map<string, PermissionRow[]>();
    for (const p of permissions) map.set(p.module, [...(map.get(p.module) ?? []), p]);
    return [...map.entries()];
  }, [permissions]);

  function pick(role: RoleRow) {
    setActiveId(role.id);
    setDraft(new Set(role.permissions));
  }

  if (!active) return null;
  const locked = active.key === 'super_admin';
  const dirty = draft.size !== active.permissions.length || active.permissions.some((p) => !draft.has(p));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <Card className="h-fit min-w-0 p-2 lg:col-span-4">
        <div className="flex items-center justify-between px-3 py-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{roles.length} roles</p>
          <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden /> New role
          </Button>
        </div>
        <ul className="space-y-0.5">
          {roles.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => pick(r)}
                aria-current={r.id === active.id}
                className={cn(
                  'flex w-full items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors',
                  r.id === active.id ? 'bg-accent/12 text-fg' : 'text-muted hover:bg-fg/5 hover:text-fg',
                )}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-semibold">
                    {r.name}
                    {r.isSystem ? <Lock className="size-3 text-muted" aria-label="System role" /> : null}
                  </span>
                  <span className="block truncate text-xs text-muted">{r.key}</span>
                </span>
                <span className="shrink-0 text-xs tabular text-muted">{r.userCount} users</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="min-w-0 p-5 lg:col-span-8">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight">{active.name}</h2>
            <p className="mt-1 text-sm text-muted">{active.description ?? 'No description.'}</p>
            <p className="mt-2 flex gap-2">
              {active.isSystem ? <Badge>System role</Badge> : <Badge tone="away">Custom role</Badge>}
              <Badge tone="neutral">{draft.size} permissions</Badge>
            </p>
          </div>
          <div className="flex gap-2">
            {!active.isSystem ? (
              <Button variant="ghost" onClick={() => setDeleting(true)} className="text-danger hover:text-danger">
                <Trash2 className="size-4" aria-hidden /> Delete
              </Button>
            ) : null}
            <Button
              disabled={locked || !dirty}
              loading={save.pending}
              onClick={() => save.run(() => apiSend('PATCH', `/admin/roles/${active.id}`, { permissions: [...draft] }), `${active.name} permissions saved`)}
            >
              Save permissions
            </Button>
          </div>
        </div>
        {locked ? (
          <p className="mb-4 rounded-md border border-gold/40 bg-gold/8 px-4 py-3 text-sm">The Super Administrator always holds every permission and cannot be edited.</p>
        ) : null}
        <div className="space-y-5">
          {modules.map(([module, perms]) => (
            <fieldset key={module}>
              <legend className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">{module}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {perms.map((p) => (
                  <label
                    key={p.key}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 text-sm transition-colors',
                      draft.has(p.key) ? 'border-accent/50 bg-accent/6' : 'border-line hover:border-line-strong',
                      locked && 'cursor-default',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-[var(--accent)]"
                      checked={draft.has(p.key)}
                      disabled={locked}
                      onChange={() =>
                        setDraft((d) => {
                          const next = new Set(d);
                          if (next.has(p.key)) next.delete(p.key);
                          else next.add(p.key);
                          return next;
                        })
                      }
                    />
                    <span>
                      <span className="block font-mono text-xs text-fg">{p.key}</span>
                      <span className="block text-xs text-muted">{p.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </Card>

      <CreateRole open={creating} onClose={() => setCreating(false)} />
      <ConfirmDialog
        open={deleting}
        title={`Delete the ${active.name} role?`}
        destructive
        message={active.userCount ? `${active.userCount} users still hold this role. Move them to another role first.` : 'This cannot be undone.'}
        confirmLabel="Delete role"
        loading={remove.pending}
        onCancel={() => setDeleting(false)}
        onConfirm={async () => {
          const ok = await remove.run(() => apiSend('DELETE', `/admin/roles/${active.id}`), 'Role deleted');
          setDeleting(false);
          if (ok) setActiveId(roles[0]?.id ?? '');
        }}
      />
    </div>
  );
}

function CreateRole({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run, pending, fieldErrors } = useAction();
  async function submit(form: HTMLFormElement) {
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const done = await run(
      () => apiSend('POST', '/admin/roles', { key: data.key, name: data.name, description: data.description || undefined, permissions: ['admin.access'] }),
      'Role created',
    );
    if (done) onClose();
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New role"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="create-role" loading={pending}>
            Create role
          </Button>
        </>
      }
    >
      <form
        id="create-role"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <Field label="Name" htmlFor="role-name" error={fieldErrors.name}>
          <Input id="role-name" name="name" required minLength={2} maxLength={60} />
        </Field>
        <Field label="Key" htmlFor="role-key" error={fieldErrors.key} hint="Lowercase letters, numbers and underscores, e.g. league_manager.">
          <Input id="role-key" name="key" required pattern="[a-z][a-z0-9_]{2,40}" className="font-mono" />
        </Field>
        <Field label="Description" htmlFor="role-description">
          <Textarea id="role-description" name="description" maxLength={300} rows={2} />
        </Field>
        <p className="text-xs text-muted">The new role starts with admin panel access only. Choose its permissions after creating it.</p>
      </form>
    </Modal>
  );
}
