'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Flame } from 'lucide-react';
import type { RankingRowDto } from '@rivala/shared';
import { isPodium } from '@/components/players/player-card';
import { Avatar } from '@/components/ui/avatar';
import { RankMovement } from '@/components/ui/rank-movement';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { useLiveChannel } from '@/lib/live';

/**
 * The table itself. It follows `ranking:<sport>` and re-renders the page when an approved result
 * or an admin change moves the table, so open pages stay current without polling.
 */
export function RankingsTable({
  rows,
  sport,
  provisional,
  links,
}: {
  rows: RankingRowDto[];
  sport: string;
  provisional: boolean;
  links: { players: boolean; teams: boolean };
}) {
  const t = useTranslations('rankings');
  const tp = useTranslations('players');
  const locale = useLocale();
  const router = useRouter();
  useLiveChannel(
    `ranking:${sport}`,
    () => router.refresh(),
    () => router.refresh(),
  );

  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-line text-[11px] font-bold uppercase tracking-wider text-muted">
          <tr>
            <th scope="col" className="w-14 px-3 py-3 text-start sm:w-16 sm:px-4">
              {provisional ? '' : t('col.position')}
            </th>
            <th scope="col" className="px-2 py-3 text-start">
              {t('col.name')}
            </th>
            <th scope="col" className="hidden px-2 py-3 text-end sm:table-cell">
              {t('col.played')}
            </th>
            <th scope="col" className="hidden px-2 py-3 text-end sm:table-cell">
              {t('col.record')}
            </th>
            <th scope="col" className="hidden px-2 py-3 text-end sm:table-cell">
              {t('col.streak')}
            </th>
            <th scope="col" className="px-3 py-3 text-end sm:px-4">
              {t('col.points')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const subject = r.player ?? r.team!;
            const name = r.player ? r.player.fullName : r.team!.name;
            const image = r.player ? r.player.avatarUrl : r.team!.logoUrl;
            const href = r.player ? (links.players ? `/players/${r.player.handle}` : null) : links.teams ? `/teams/${r.team!.slug}` : null;
            const podium = !provisional && isPodium(r.position);
            const city = r.player ? r.player.city : r.team!.city;
            const record = t('record', { wins: r.wins, draws: r.draws, losses: r.losses });
            return (
              <tr
                key={subject.id}
                className={cn('border-b border-line/70 last:border-b-0', r.position === 1 && !provisional && 'bg-accent/[0.07]')}
                data-testid="ranking-row"
              >
                <td className="px-3 py-3 sm:px-4">
                  {provisional || r.position === null ? (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted">{tp('provisional')}</span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <span
                        data-testid="position"
                        className={cn('w-7 font-display text-2xl font-extrabold leading-none tabular', podium ? 'text-gold' : 'text-fg')}
                      >
                        {r.position}
                      </span>
                      <RankMovement position={r.position} previous={r.previousPosition} newLabel={tp('new')} />
                    </span>
                  )}
                </td>
                <td className="px-2 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={name} src={image} size="sm" className={podium ? 'ring-2 ring-gold' : undefined} />
                    <div className="min-w-0">
                      {href ? (
                        <Link href={href} className="block truncate font-semibold text-fg hover:underline">
                          {name}
                        </Link>
                      ) : (
                        <span className="block truncate font-semibold text-fg">{name}</span>
                      )}
                      <span className="block truncate text-xs text-muted">{city ?? '\u00a0'}</span>
                      {/* Phones have no room for the played and record columns. */}
                      <span className="block truncate text-xs tabular text-muted sm:hidden">{record}</span>
                    </div>
                  </div>
                </td>
                <td className="hidden px-2 py-3 text-end tabular text-muted sm:table-cell">{r.matches}</td>
                <td className="hidden px-2 py-3 text-end tabular text-muted sm:table-cell">{record}</td>
                <td className="hidden px-2 py-3 text-end tabular sm:table-cell">
                  {r.streak > 1 ? (
                    <span className="inline-flex items-center gap-1 text-success">
                      <Flame className="size-3.5" aria-hidden />
                      {t('streakWins', { count: r.streak })}
                    </span>
                  ) : r.streak < -1 ? (
                    <span className="text-muted">{t('streakLosses', { count: -r.streak })}</span>
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </td>
                <td className="px-3 py-3 text-end font-display sm:px-4 text-xl font-bold tabular text-fg">{formatNumber(r.points, locale)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
