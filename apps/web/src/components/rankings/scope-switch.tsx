'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Select } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { rankingsHref, type RankingsQuery } from './query';

type Place = { value: string; label: string };

/** Global / country / city, with a picker for which country or city. Sport, season and tab are kept. */
export function ScopeSwitch({ query, countries, cities }: { query: RankingsQuery; countries: Place[]; cities: Place[] }) {
  const t = useTranslations('rankings');
  const router = useRouter();
  const scope = query.scope ?? 'GLOBAL';
  const options = {
    GLOBAL: null,
    COUNTRY: countries,
    CITY: cities,
  } as const;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label={t('scope.label')} className="inline-flex rounded-md border border-line p-0.5">
        {(['GLOBAL', 'COUNTRY', 'CITY'] as const).map((s) => {
          const list = options[s];
          if (list && list.length === 0) return null;
          const ref = s === scope ? query.ref : list?.[0]?.value;
          return (
            <Link
              key={s}
              aria-current={s === scope ? 'page' : undefined}
              href={rankingsHref(query, { scope: s, ref })}
              className={cn(
                'rounded-sm px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors',
                s === scope ? 'bg-fg text-bg' : 'text-muted hover:text-fg',
              )}
            >
              {t(`scope.${s}`)}
            </Link>
          );
        })}
      </nav>
      {scope !== 'GLOBAL' ? (
        <div className="w-44">
          <Select
            aria-label={t(`scope.${scope}`)}
            value={query.ref ?? ''}
            onChange={(e) => router.push(rankingsHref(query, { ref: e.target.value }))}
            className="h-9"
          >
            {(options[scope] ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
    </div>
  );
}
