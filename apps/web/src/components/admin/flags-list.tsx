'use client';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { useAction } from './use-action';

export type Flag = { key: string; description: string; enabled: boolean };

const GROUPS: [string, string, (k: string) => boolean][] = [
  ['Website modules', 'Turn on a module once its pages are ready. Its menu link then points to the module instead of the homepage section.', (k) => k.startsWith('module.')],
  ['Sign-in', 'Third-party sign-in providers. Each needs its keys set on the server first.', (k) => k.startsWith('auth.')],
  ['Store', 'Payment options for the store.', (k) => k.startsWith('store.')],
];

export function FlagsList({ flags }: { flags: Flag[] }) {
  const { run, pending } = useAction();
  const grouped = GROUPS.map(([title, hint, test]) => ({ title, hint, items: flags.filter((f) => test(f.key)) }));
  const other = flags.filter((f) => !GROUPS.some(([, , test]) => test(f.key)));
  if (other.length) grouped.push({ title: 'Other', hint: '', items: other });

  return (
    <div className="space-y-6">
      {grouped
        .filter((g) => g.items.length)
        .map((g) => (
          <Card key={g.title} className="p-5">
            <h2 className="font-display text-xl font-bold uppercase tracking-tight">{g.title}</h2>
            {g.hint ? <p className="mt-1 text-xs text-muted">{g.hint}</p> : null}
            <ul className="mt-4 divide-y divide-line/60">
              {g.items.map((f) => (
                <li key={f.key} className="flex items-center justify-between gap-4 py-3">
                  <span>
                    <span className="block text-sm font-medium">{f.description}</span>
                    <span className="block font-mono text-xs text-muted">{f.key}</span>
                  </span>
                  <Switch
                    checked={f.enabled}
                    disabled={pending}
                    label={f.description}
                    onChange={(enabled) => run(() => apiSend('PATCH', `/admin/feature-flags/${f.key}`, { enabled }), `${f.key} ${enabled ? 'on' : 'off'}`)}
                  />
                </li>
              ))}
            </ul>
          </Card>
        ))}
    </div>
  );
}
