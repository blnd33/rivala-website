import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { MapPin, Users } from 'lucide-react';
import type { TeamCardDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { isPodium } from '@/components/players/player-card';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

export function TeamCard({ team }: { team: TeamCardDto }) {
  const t = useTranslations('teams');
  const tp = useTranslations('players');
  const locale = useLocale();
  const r = team.ranking;
  const podium = !r?.provisional && isPodium(r?.position);
  return (
    <Link
      href={`/teams/${team.slug}`}
      className={cn(
        'group flex h-full flex-col rounded-lg border bg-surface p-4 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]',
        podium ? 'border-gold/60' : 'border-line hover:border-line-strong',
      )}
    >
      <div className="flex items-center gap-3">
        <Avatar name={team.name} src={team.logoUrl} size="md" />
        <div className="min-w-0">
          <p className="truncate font-semibold text-fg group-hover:underline">{team.name}</p>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
            <SportIcon icon={team.sport.icon} className="size-3.5" />
            {team.sport.name}
          </p>
        </div>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-3 text-xs text-muted">
        <div className="space-y-1">
          <p className="flex items-center gap-1">
            <Users className="size-3" aria-hidden />
            {t('members', { count: team.members })}
          </p>
          {team.city ? (
            <p className="flex items-center gap-1">
              <MapPin className="size-3" aria-hidden />
              {team.city}
            </p>
          ) : null}
        </div>
        <div className="text-end">
          {!r ? (
            <p>{tp('unranked')}</p>
          ) : r.provisional || r.position === null ? (
            <p className="font-bold uppercase tracking-wider">{tp('provisional')}</p>
          ) : (
            <p className={cn('font-display text-3xl font-extrabold leading-none tabular', podium ? 'text-gold' : 'text-fg')}>#{r.position}</p>
          )}
          {r ? <p className="mt-1 tabular">{tp('points', { points: formatNumber(r.points, locale) })}</p> : null}
        </div>
      </div>
    </Link>
  );
}
