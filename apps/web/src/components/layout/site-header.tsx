'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Menu } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { ButtonLink, IconButton } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import type { NavItem, NavUser } from '@/lib/site';
import { LanguageSwitcher } from './language-switcher';
import { ThemeToggle } from './theme-toggle';
import { UserMenu } from './user-menu';
import { MobileMenu } from './mobile-menu';
import { NotificationBell } from './notification-bell';

export function SiteHeader({ items, user, brand }: { items: NavItem[]; user: NavUser | null; brand: string }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // The inline links depend on which modules are on and on the language, so no breakpoint
  // fits them all: the nav takes the free space and hands over to the menu button when they overflow.
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  useLayoutEffect(() => {
    const nav = navRef.current;
    const list = listRef.current;
    if (!nav || !list) return;
    const measure = () => setCollapsed(list.scrollWidth > nav.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <a
        href="#main"
        className="sr-only z-[70] rounded-md bg-accent px-4 py-2 font-semibold text-white focus:not-sr-only focus:fixed focus:start-4 focus:top-3"
      >
        {t('skip')}
      </a>
      <header
        className={cn(
          'sticky top-0 z-50 border-b transition-[background-color,border-color] duration-200',
          // Always a glass bar, so it stays legible over photographs in both themes.
          'bg-[var(--nav-glass)] backdrop-blur-md',
          scrolled ? 'border-line' : 'border-transparent',
        )}
      >
        <div className="wrap flex h-16 items-center gap-6">
          <Link href="/" aria-label={brand} className="shrink-0">
            <Logo name={brand} />
          </Link>
          <nav
            ref={navRef}
            aria-label="Main"
            aria-hidden={collapsed || undefined}
            className={cn('hidden min-w-0 flex-1 overflow-hidden lg:block', collapsed && 'invisible')}
          >
            <ul ref={listRef} className="flex w-max items-center">
              {items.map((item) => {
                const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      aria-current={active && item.href === pathname ? 'page' : undefined}
                      className={cn(
                        'relative rounded-md px-2.5 py-2 text-sm font-semibold uppercase tracking-wide transition-colors',
                        active && item.href === pathname ? 'text-fg' : 'text-muted hover:text-fg',
                      )}
                    >
                      {t(item.key)}
                      {active && item.href === pathname ? (
                        <span aria-hidden className="absolute inset-x-2.5 -bottom-[13px] h-0.5 bg-accent" />
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="ms-auto flex items-center gap-1">
            <div className="hidden items-center gap-1 md:flex">
              <LanguageSwitcher signedIn={Boolean(user)} />
              <ThemeToggle signedIn={Boolean(user)} />
            </div>
            {user ? (
              <>
                <NotificationBell userId={user.id} />
                <UserMenu user={user} />
              </>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <ButtonLink href="/login" variant="ghost" size="sm" className="text-fg">
                  {t('signIn')}
                </ButtonLink>
                <ButtonLink href="/register" size="sm">
                  {t('joinShort')}
                </ButtonLink>
              </div>
            )}
            <IconButton label={t('menu')} className={collapsed ? undefined : 'lg:hidden'} onClick={() => setOpen(true)} aria-expanded={open} aria-controls="mobile-menu">
              <Menu className="size-5" aria-hidden />
            </IconButton>
          </div>
        </div>
      </header>
      <MobileMenu open={open} onClose={() => setOpen(false)} items={items} user={user} />
    </>
  );
}
