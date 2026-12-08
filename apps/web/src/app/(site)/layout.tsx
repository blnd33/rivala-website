import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { MobileTabBar } from '@/components/layout/mobile-tab-bar';
import { getMe, getSettings, navItems, toNavUser } from '@/lib/site';

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [settings, me] = await Promise.all([getSettings(), getMe()]);
  const items = navItems(settings.flags);
  const user = toNavUser(me);
  return (
    <>
      {settings.maintenance.enabled ? (
        <div role="status" className="bg-gold px-4 py-2 text-center text-sm font-semibold text-ink-950">
          {settings.maintenance.message}
        </div>
      ) : null}
      <SiteHeader items={items} user={user} brand={settings.branding.name} />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <SiteFooter settings={settings} items={items} />
      <MobileTabBar items={items} user={user} />
    </>
  );
}
