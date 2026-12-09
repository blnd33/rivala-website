import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { OwnProfileDto } from '@rivala/shared';
import { AccountNav } from '@/components/account/account-nav';
import { Panel } from '@/components/account/account-panels';
import { ProfileDetailsForm } from '@/components/account/profile-details-form';
import { ImageUpload } from '@/components/forms/image-upload';
import { PrivacyToggles } from '@/components/forms/privacy-toggles';
import { ButtonLink } from '@/components/ui/button';
import { apiGet, apiTry } from '@/lib/api.server';
import { requireMe } from '@/lib/pages.server';
import { getSettings } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('profile');
  return { title: t('title'), robots: { index: false } };
}

export default async function ProfilePage() {
  await requireMe('/account/profile');
  const [t, profile, cities, settings] = await Promise.all([
    getTranslations('profile'),
    apiGet<OwnProfileDto>('/me/profile'),
    apiTry<{ id: string; name: string }[]>('/cities'),
    getSettings(),
  ]);
  const players = Boolean(settings.flags['module.players']);
  const maxBytes = settings.uploads.maxBytes;

  return (
    <div className="wrap py-10 md:py-16">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg md:text-5xl">{t('title')}</h1>
        {players && profile.rivalaId ? (
          <ButtonLink href={`/players/${profile.handle}`} variant="outline" size="sm">
            {t('viewPublic')}
          </ButtonLink>
        ) : null}
      </header>
      <AccountNav players={players} teams={Boolean(settings.flags['module.teams'])} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <Panel title={t('details')}>
            <ProfileDetailsForm profile={profile} cities={cities ?? []} />
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <Panel title={t('photos')} hint={t('photosHint')}>
            <div className="space-y-6">
              <ImageUpload endpoint="/me/avatar" current={profile.avatarUrl} shape="circle" label={t('avatar')} maxBytes={maxBytes} name={profile.fullName} />
              <ImageUpload endpoint="/me/cover" current={profile.coverUrl} shape="wide" label={t('cover')} maxBytes={maxBytes} />
            </div>
          </Panel>
          <Panel title={t('privacy')} hint={t('privacyHint')}>
            <PrivacyToggles initial={profile.privacy} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
