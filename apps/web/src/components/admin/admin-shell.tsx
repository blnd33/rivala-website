'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Menu, X } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { Avatar } from '@/components/ui/avatar';
import { IconButton } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { visibleNav } from './nav';

export function AdminShell({
  permissions,
  flags,
  user,
  children,
}: {
  permissions: string[];
  flags: Record<string, boolean>;
  user: { name: string; avatarUrl: string | null; role: string };
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const groups = visibleNav(permissions, flags);
  useEffect(() => setOpen(false), [pathname]);

  const nav = (
    <nav aria-label="Admin" className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
      {groups.map((g) => (
        <div key={g.label}>
          <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted">{g.label}</p>
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      active ? 'bg-accent/12 text-fg shadow-[inset_2px_0_0_var(--accent)]' : 'text-muted hover:bg-fg/5 hover:text-fg',
                    )}
                  >
                    <Icon className={cn('size-4', active ? 'text-accent-text' : '')} aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-line px-5">
        <Link href="/admin" className="flex items-center gap-2">
          <Logo />
          <span className="rounded-xs bg-accent px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Admin</span>
        </Link>
        <IconButton label="Close menu" className="lg:hidden" onClick={() => setOpen(false)}>
          <X className="size-5" aria-hidden />
        </IconButton>
      </div>
      {nav}
      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-md px-2 py-2">
          <Avatar name={user.name} src={user.avatarUrl} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-fg">{user.name}</p>
            <p className="truncate text-xs capitalize text-muted">{user.role.replace(/_/g, ' ')}</p>
          </div>
        </div>
        <Link href="/" className="mt-1 flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-fg/5 hover:text-fg">
          <ArrowLeft className="size-4" aria-hidden />
          Back to site
        </Link>
      </div>
    </div>
  );

  return (
    <div dir="ltr" lang="en" className="min-h-[100dvh] bg-bg">
      <aside className="fixed inset-y-0 start-0 z-40 hidden w-64 border-e border-line bg-surface-sunken lg:block">{sidebar}</aside>
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink-950/70" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72 border-e border-line bg-surface-sunken">{sidebar}</aside>
        </div>
      ) : null}
      <div className="lg:ps-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-[var(--nav-glass)] px-4 backdrop-blur-md lg:hidden">
          <IconButton label="Open menu" onClick={() => setOpen(true)}>
            <Menu className="size-5" aria-hidden />
          </IconButton>
          <Logo />
        </header>
        <main id="main" className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-10">
          {children}
        </main>
      </div>
    </div>
  );
}
