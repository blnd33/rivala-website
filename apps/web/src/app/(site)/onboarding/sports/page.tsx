import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { OwnSportDto } from '@rivala/shared';
import { MySports } from '@/components/account/my-sports';
import { ButtonLink } from '@/components/ui/button';
import { apiGet } from '@/lib/api.server';
import { requireFlag, requireMe, sportsWithFields } from '@/lib/pages.server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('onboarding');
  return { title: t('title'), robots: { index: false } };
}

/** First stop after registering: pick the sports you play and answer each sport's questions. */
export default async function OnboardingSportsPage() {
  await requireFlag('module.players');
  await requireMe('/onboarding/sports');
  const [t, sports, mine] = await Promise.all([getTranslations('onboarding'), sportsWithFields(), apiGet<OwnSportDto[]>('/me/sports')]);
  return (
    <div className="wrap py-10 md:py-16">
      <header className="mb-8 max-w-2xl">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent-text">{t('step')}</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-6xl">{t('title')}</h1>
        <p className="mt-3 text-muted">{t('subtitle')}</p>
      </header>
      <MySports sports={sports} mine={mine} />
      <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <ButtonLink href="/account/profile" size="lg" variant={mine.length ? 'primary' : 'outline'}>
          {mine.length ? t('continue') : t('skip')}
        </ButtonLink>
        <p className="text-sm text-muted">{mine.length ? t('chosen', { count: mine.length }) : t('later')}</p>
      </div>
    </div>
  );
}
