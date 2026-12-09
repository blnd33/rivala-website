'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';

/** Tabs across the account pages. Sports and teams appear only when their modules are on. */
export function AccountNav({ players, teams }: { players: boolean; teams: boolean }) {
  const t = useTranslations('account.nav');
  const path = usePathname();
  const items = [
    { href: '/account', label: t('overview') },
    { href: '/account/profile', label: t('profile') },
    ...(players ? [{ href: '/account/sports', label: t('sports') }] : []),
    ...(teams ? [{ href: '/account/teams', label: t('teams') }] : []),
  ];
  return (
    <nav aria-label={t('label')} className="no-scrollbar mb-8 flex gap-1 overflow-x-auto border-b border-line">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={path === i.href ? 'page' : undefined}
          className={cn(
            '-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
            path === i.href ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg',
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
