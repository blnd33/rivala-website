import { useLocale, useTranslations } from 'next-intl';
import type { ScopeRankingDto } from '@rivala/shared';
import { RankMovement } from '@/components/ui/rank-movement';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { isPodium } from './player-card';

/** One tile per scope (global, country, city) with the position, movement and points. */
export function RankingBadges({ rankings }: { rankings: ScopeRankingDto[] }) {
  const t = useTranslations('players');
  const locale = useLocale();
  if (rankings.length === 0) return <p className="text-sm text-muted">{t('noRanking')}</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {rankings.map((r) => {
        const podium = !r.provisional && isPodium(r.position);
        return (
          <li key={r.scope} className={cn('rounded-lg border bg-surface p-4', podium ? 'border-gold/60' : 'border-line')}>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{r.scope === 'GLOBAL' ? t('scope.GLOBAL') : r.label}</p>
            <div className="mt-2 flex items-center gap-2">
              {r.provisional || r.position === null ? (
                <span className="font-display text-2xl font-bold uppercase text-muted">{t('provisional')}</span>
              ) : (
                <>
                  <span className={cn('font-display text-4xl font-extrabold leading-none tabular', podium ? 'text-gold' : 'text-fg')}>#{r.position}</span>
                  <RankMovement position={r.position} previous={r.previousPosition} newLabel={t('new')} />
                </>
              )}
            </div>
            <p className="mt-2 text-xs text-muted tabular">
              {t('points', { points: formatNumber(r.points, locale) })} · {t('record', { wins: r.wins, draws: r.draws, losses: r.losses })}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
