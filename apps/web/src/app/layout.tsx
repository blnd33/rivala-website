import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Barlow, Barlow_Condensed, Noto_Kufi_Arabic } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { isLocale, localeDir } from '@rivala/shared';
import { getMe, getSettings } from '@/lib/site';
import { Providers } from './providers';
import './globals.css';

const barlow = Barlow({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-barlow', display: 'swap' });
const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-barlow-condensed',
  display: 'swap',
});
const kufi = Noto_Kufi_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600', '700', '800'], variable: '--font-kufi', display: 'swap' });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  const settings = await getSettings();
  const title = t('title');
  const description = settings.seo.description || t('description');
  return {
    metadataBase: new URL(siteUrl),
    title: { default: title, template: `%s · ${settings.branding.name}` },
    description,
    applicationName: settings.branding.name,
    openGraph: { type: 'website', siteName: settings.branding.name, title, description, images: ['/og.jpg'] },
    twitter: { card: 'summary_large_image', title, description, images: ['/og.jpg'] },
    appleWebApp: { capable: true, title: settings.branding.name, statusBarStyle: 'black-translucent' },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0A151B' },
    { media: '(prefers-color-scheme: light)', color: '#F5F0EB' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : 'en';
  const me = await getMe();
  return (
    <html
      lang={locale}
      dir={localeDir(locale)}
      data-theme={me?.theme === 'light' ? 'light' : 'dark'}
      className={`${barlow.variable} ${barlowCondensed.variable} ${kufi.variable}`}
      suppressHydrationWarning
    >
      <body className="bg-bg text-fg antialiased">
        <NextIntlClientProvider>
          <Providers theme={me?.theme === 'light' ? 'light' : 'dark'}>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
