import { getTranslations } from 'next-intl/server';
import type { HomeDto } from '@rivala/shared';
import { Hero } from '@/components/home/hero';
import { SectionBoundary } from '@/components/home/section-boundary';
import {
  FeaturedPlayerSection,
  JoinCta,
  LiveSection,
  NewsSection,
  RankingsSection,
  ResultsSection,
  SportsSection,
  StatsSection,
  TournamentsSection,
  VenuesSection,
} from '@/components/home/sections';
import { apiGet } from '@/lib/api.server';
import { getMe, getSettings } from '@/lib/site';

export default async function HomePage() {
  // A failure here (API down) is caught by error.tsx; sections with no rows show their own empty state.
  const [home, me, t, settings] = await Promise.all([apiGet<HomeDto>('/home'), getMe(), getTranslations('home'), getSettings()]);
  const sectionError = t('error');
  const live = home.liveMatches;

  return (
    <>
      <Hero
        banners={home.banners}
        featuredLive={live[0] ?? null}
        copy={{
          eyebrow: t('hero.eyebrow'),
          title: t('hero.title'),
          body: t('hero.body'),
          join: t('hero.join'),
          explore: t('hero.explore'),
          liveNow: live.length ? t('hero.liveNow', { count: live.length }) : null,
          liveLabel: t('live.live'),
        }}
      />
      <SectionBoundary message={sectionError}>
        <SportsSection sports={home.sports} />
      </SectionBoundary>
      <SectionBoundary message={sectionError}>
        <LiveSection matches={live} />
      </SectionBoundary>
      <SectionBoundary message={sectionError}>
        <RankingsSection players={home.topPlayers} teams={home.topTeams} flags={settings.flags} />
      </SectionBoundary>
      <SectionBoundary message={sectionError}>
        <TournamentsSection tournaments={home.upcomingTournaments} />
      </SectionBoundary>
      <SectionBoundary message={sectionError}>
        <FeaturedPlayerSection player={home.featuredPlayer} />
      </SectionBoundary>
      <SectionBoundary message={sectionError}>
        <ResultsSection matches={home.recentResults} />
      </SectionBoundary>
      <SectionBoundary message={sectionError}>
        <VenuesSection venues={home.featuredVenues} sports={home.sports} />
      </SectionBoundary>
      <SectionBoundary message={sectionError}>
        <NewsSection news={home.latestNews} />
      </SectionBoundary>
      <SectionBoundary message={sectionError}>
        <StatsSection stats={home.stats} />
      </SectionBoundary>
      <JoinCta signedIn={Boolean(me)} image={home.banners[0]?.imageUrl ?? null} />
    </>
  );
}
