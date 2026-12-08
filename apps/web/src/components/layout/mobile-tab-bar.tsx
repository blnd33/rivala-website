'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Home, Radio, Trophy, UserRound } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { NavItem, NavUser } from '@/lib/site';

/** Thumb-reach navigation on phones: home, live, rankings and the account. */
export function MobileTabBar({ items, user }: { items: NavItem[]; user: NavUser | null }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const href = (key: string, fallback: string) => items.find((i) => i.key === key)?.href ?? fallback;
  const tabs = [
    { key: 'home', href: '/', icon: Home },
    { key: 'matches', href: href('matches', '/#live'), icon: Radio },
    { key: 'rankings', href: href('rankings', '/#rankings'), icon: Trophy },
    user ? { key: 'account', href: '/account', icon: UserRound } : { key: 'signIn', href: '/login', icon: UserRound },
  ];
  return (
    <nav
      aria-label="Quick"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[var(--nav-glass)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="grid grid-cols-4">
        {tabs.map(({ key, href: to, icon: Icon }) => {
          const active = to === pathname;
          return (
            <li key={key}>
              <Link
                href={to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold uppercase tracking-wider',
                  active ? 'text-accent-text' : 'text-muted',
                )}
              >
                <Icon className="size-5" aria-hidden />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
