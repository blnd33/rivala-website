import Link from 'next/link';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { Logo } from '@/components/brand/logo';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { Photo } from '@/components/ui/photo';
import { getSettings } from '@/lib/site';

const SIDE_PHOTO = 'https://images.unsplash.com/photo-1770230901556-4e1c0bacfb09?auto=format&fit=crop&w=1440&q=80';

/** Split screen: the arena on one side (desktop only), the form on the other. */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const [t, settings] = await Promise.all([getTranslations(), getSettings()]);
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-2">
      <aside className="relative isolate hidden overflow-hidden bg-ink-950 text-cream lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="absolute inset-0 -z-10">
          <Photo src={SIDE_PHOTO} alt="" sizes="50vw" priority />
        </div>
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-ink-950 via-ink-950/60 to-ink-950/30" />
        <div aria-hidden className="absolute inset-y-0 end-0 -z-10 w-1 bg-gradient-to-b from-rival-500 to-steel-500" />
        <Link href="/" aria-label={settings.branding.name} className="self-start">
          <Logo name={settings.branding.name} className="[&_span]:text-cream" />
        </Link>
        <div>
          <p className="font-display text-6xl font-extrabold uppercase leading-[0.9] tracking-tight">{t('footer.tagline')}</p>
          <p className="mt-4 max-w-md text-cream/80">{t('footer.about')}</p>
        </div>
      </aside>
      <div className="flex flex-col">
        <header className="flex h-16 items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label={settings.branding.name} className="lg:invisible">
            <Logo name={settings.branding.name} />
          </Link>
          <div className="flex items-center gap-1">
            <LanguageSwitcher signedIn={false} />
            <ThemeToggle signedIn={false} />
          </div>
        </header>
        <main id="main" className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
          <div className="w-full max-w-md">{children}</div>
        </main>
      </div>
    </div>
  );
}
