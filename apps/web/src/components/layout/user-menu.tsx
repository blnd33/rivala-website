'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LayoutDashboard, LogOut, UserRound } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { apiSend } from '@/lib/api.client';
import type { NavUser } from '@/lib/site';

export function UserMenu({ user }: { user: NavUser }) {
  const t = useTranslations('nav');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function signOut() {
    await apiSend('POST', '/auth/logout').catch(() => undefined);
    setOpen(false);
    router.push('/');
    router.refresh();
  }

  const item = 'flex items-center gap-2.5 rounded-sm px-3 py-2 text-sm text-fg transition-colors hover:bg-fg/5';
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={user.fullName}
        className="flex items-center gap-2 rounded-full p-0.5 transition-shadow hover:ring-2 hover:ring-line-strong"
      >
        <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
      </button>
      {open ? (
        <div role="menu" className="absolute end-0 top-12 z-50 w-64 rounded-lg border border-line bg-surface p-1.5 shadow-2xl">
          <div className="border-b border-line px-3 pb-3 pt-2">
            <p className="truncate font-semibold text-fg">{user.fullName}</p>
            <p className="truncate text-xs text-muted">@{user.username}</p>
            {user.rivalaId ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-xs bg-accent/12 px-2 py-0.5 text-[11px] font-bold tracking-wider text-accent-text">
                {t('rivalaId')} <span className="tabular" dir="ltr">{user.rivalaId}</span>
              </p>
            ) : null}
          </div>
          <div className="pt-1.5">
            <Link role="menuitem" href="/account" className={item} onClick={() => setOpen(false)}>
              <UserRound className="size-4 text-muted" aria-hidden />
              {t('account')}
            </Link>
            {user.isAdmin ? (
              <Link role="menuitem" href="/admin" className={item} onClick={() => setOpen(false)}>
                <LayoutDashboard className="size-4 text-muted" aria-hidden />
                {t('admin')}
              </Link>
            ) : null}
            <button role="menuitem" type="button" onClick={signOut} className={`${item} w-full`}>
              <LogOut className="size-4 text-muted rtl:rotate-180" aria-hidden />
              {t('signOut')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
