import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { OwnSportDto } from '@rivala/shared';
import { AccountNav } from '@/components/account/account-nav';
import { MySports } from '@/components/account/my-sports';
import { apiGet } from '@/lib/api.server';
import { requireFlag, requireMe, sportsWithFields } from '@/lib/pages.server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sports');
  return { title: t('title'), robots: { index: false } };
}

export default async function AccountSportsPage() {
  const settings = await requireFlag('module.players');
  await requireMe('/account/sports');
  const [t, sports, mine] = await Promise.all([getTranslations('sports'), sportsWithFields(), apiGet<OwnSportDto[]>('/me/sports')]);
  return (
    <div className="wrap py-10 md:py-16">
      <header className="mb-6">
        <h1 className="font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-5xl">{t('title')}</h1>
        <p className="mt-2 max-w-2xl text-muted">{t('subtitle')}</p>
      </header>
      <AccountNav players teams={Boolean(settings.flags['module.teams'])} />
      <MySports sports={sports} mine={mine} />
    </div>
  );
}
