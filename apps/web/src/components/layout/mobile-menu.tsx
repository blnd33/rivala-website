'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { ButtonLink, IconButton } from '@/components/ui/button';
import type { NavItem, NavUser } from '@/lib/site';
import { LanguageSwitcher } from './language-switcher';
import { ThemeToggle } from './theme-toggle';

export function MobileMenu({ open, onClose, items, user }: { open: boolean; onClose: () => void; items: NavItem[]; user: NavUser | null }) {
  const t = useTranslations();
  const pathname = usePathname();

  useEffect(() => {
    onClose();
    // Close whenever the route changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          id="mobile-menu"
          role="dialog"
          aria-modal="true"
          aria-label={t('nav.menu')}
          className="fixed inset-0 z-[65] flex flex-col bg-bg lg:hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <div className="wrap flex h-16 items-center justify-between">
            <Logo />
            <IconButton label={t('nav.closeMenu')} onClick={onClose} className="-me-2">
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
          <nav aria-label="Main" className="wrap flex-1 overflow-y-auto pb-8 pt-4">
            <ul className="flex flex-col">
              {items.map((item, i) => (
                <motion.li
                  key={item.key}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.03 * i, duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Link
                    href={item.href}
                    onClick={onClose}
                    className="block border-b border-line py-4 font-display text-3xl font-bold uppercase tracking-tight text-fg"
                  >
                    {t(`nav.${item.key}`)}
                  </Link>
                </motion.li>
              ))}
            </ul>
            <div className="mt-8 space-y-6">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">{t('prefs.language')}</p>
                <LanguageSwitcher signedIn={Boolean(user)} variant="list" />
              </div>
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">{t('prefs.theme')}</p>
                <ThemeToggle signedIn={Boolean(user)} />
              </div>
            </div>
          </nav>
          {user ? null : (
            <div className="wrap grid grid-cols-2 gap-3 border-t border-line py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <ButtonLink href="/login" variant="outline" size="lg" onClick={onClose}>
                {t('nav.signIn')}
              </ButtonLink>
              <ButtonLink href="/register" size="lg" onClick={onClose}>
                {t('nav.join')}
              </ButtonLink>
            </div>
          )}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
