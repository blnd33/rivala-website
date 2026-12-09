import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { OwnProfileDto, OwnSportDto } from '@rivala/shared';
import { Panel } from '@/components/account/account-panels';
import { NewTeamForm } from '@/components/teams/new-team-form';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { apiTry } from '@/lib/api.server';
import { requireFlag, requireMe } from '@/lib/pages.server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('teams');
  return { title: t('new'), robots: { index: false } };
}

export default async function NewTeamPage() {
  await requireFlag('module.teams');
  await requireMe('/teams/new');
  const [t, mine, profile, cities] = await Promise.all([
    getTranslations('teams'),
    apiTry<OwnSportDto[]>('/me/sports'),
    apiTry<OwnProfileDto>('/me/profile'),
    apiTry<{ id: string; name: string }[]>('/cities'),
  ]);
  const sports = (mine ?? []).filter((s) => s.sport.type === 'TEAM').map((s) => ({ id: s.sport.id, name: s.sport.name }));
  return (
    <div className="wrap max-w-3xl py-10 md:py-16">
      <h1 className="mb-2 font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-5xl">{t('new')}</h1>
      <p className="mb-8 text-muted">{t('newHint')}</p>
      {sports.length === 0 ? (
        <EmptyState message={t('needTeamSport')} action={<ButtonLink href="/account/sports">{t('addSport')}</ButtonLink>} />
      ) : (
        <Panel title={t('details')}>
          <NewTeamForm sports={sports} cities={cities ?? []} defaultCityId={profile?.city?.id ?? null} />
        </Panel>
      )}
    </div>
  );
}
