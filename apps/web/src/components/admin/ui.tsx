import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto rounded-lg border border-line bg-surface', className)}>
      <table className="w-full min-w-[640px] text-left text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th scope="col" className={cn('border-b border-line bg-surface-sunken px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-muted', className)}>
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn('border-b border-line/60 px-4 py-3 align-middle text-fg', className)}>{children}</td>;
}

export function StatusDot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold', ok ? 'text-success' : 'text-muted')}>
      <span aria-hidden className={cn('size-1.5 rounded-full', ok ? 'bg-success' : 'bg-muted')} />
      {label}
    </span>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: 'accent' | 'away' }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{label}</p>
      <p className={cn('mt-2 font-display text-4xl font-extrabold leading-none tabular', tone === 'accent' ? 'text-accent-text' : 'text-fg')}>{value}</p>
      {hint ? <p className="mt-1.5 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

/** Builds pagination hrefs that keep the current filters. */
export function pageHref(base: string, params: Record<string, string | undefined>, page: number) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  q.set('page', String(page));
  return `${base}?${q.toString()}`;
}

export function Forbidden() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <p className="font-display text-7xl font-extrabold text-accent">403</p>
      <h1 className="font-display text-2xl font-bold uppercase">You do not have access to this page</h1>
      <p className="max-w-md text-sm text-muted">Ask a Super Administrator to give your role the permission this page needs.</p>
      <Link href="/admin" className="text-sm font-semibold text-accent-text hover:underline">
        Back to dashboard
      </Link>
    </div>
  );
}
