'use client';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Select } from '@/components/ui/field';
import { rankingsHref, type RankingsQuery } from './query';

export function SeasonPicker({ query, seasons }: { query: RankingsQuery; seasons: { slug: string; name: string; status: string }[] }) {
  const t = useTranslations('rankings');
  const router = useRouter();
  if (seasons.length < 2) return null;
  return (
    <div className="w-full sm:w-60">
      <Select
        aria-label={t('season')}
        value={query.season ?? seasons.find((s) => s.status === 'ACTIVE')?.slug ?? seasons[0].slug}
        onChange={(e) => router.push(rankingsHref(query, { season: e.target.value }))}
        className="h-9"
      >
        {seasons.map((s) => (
          <option key={s.slug} value={s.slug}>
            {s.status === 'ACTIVE' ? t('current', { name: s.name }) : s.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
