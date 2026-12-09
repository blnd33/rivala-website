import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { MapPin } from 'lucide-react';
import type { PlayerCardDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

/** Positions 1–3 get the gold accent everywhere a position is shown. */
export function isPodium(position: number | null | undefined): position is number {
  return typeof position === 'number' && position >= 1 && position <= 3;
}

/**
 * Directory card: photo, name, Rivala ID, main sport and the global standing in it. Provisional
 * players show "Provisional" instead of a position; a hidden city is simply absent from the DTO.
 */
export function PlayerCard({ player }: { player: PlayerCardDto }) {
  const t = useTranslations('players');
  const locale = useLocale();
  const r = player.ranking;
  const podium = !r?.provisional && isPodium(r?.position);
  return (
    <Link
      href={`/players/${player.handle}`}
      className={cn(
        'group flex h-full flex-col rounded-lg border bg-surface p-4 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]',
        podium ? 'border-gold/60' : 'border-line hover:border-line-strong',
      )}
    >
      <div className="flex items-center gap-3">
        <Avatar name={player.fullName} src={player.avatarUrl} size="md" className={podium ? 'ring-2 ring-gold' : undefined} />
        <div className="min-w-0">
          <p className="truncate font-semibold text-fg group-hover:underline">{player.fullName}</p>
          <p className="text-xs text-muted" dir="ltr">
            {player.rivalaId}
          </p>
        </div>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-3">
        <div className="min-w-0 text-xs text-muted">
          {player.sport ? (
            <p className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-fg">
              <SportIcon icon={player.sport.icon} className="size-3.5" />
              <span className="truncate">{player.sport.name}</span>
            </p>
          ) : null}
          {player.city ? (
            <p className="mt-1 flex items-center gap-1" data-testid="player-city">
              <MapPin className="size-3" aria-hidden />
              {player.city}
            </p>
          ) : null}
        </div>
        <div className="text-end">
          {!r ? (
            <p className="text-xs text-muted">{t('unranked')}</p>
          ) : r.provisional || r.position === null ? (
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{t('provisional')}</p>
          ) : (
            <p
              data-testid="player-position"
              className={cn('font-display text-3xl font-extrabold leading-none tabular', podium ? 'text-gold' : 'text-fg')}
              aria-label={t('positionLabel', { position: r.position })}
            >
              #{r.position}
            </p>
          )}
          {r ? <p className="mt-1 text-xs text-muted tabular">{t('points', { points: formatNumber(r.points, locale) })}</p> : null}
        </div>
      </div>
    </Link>
  );
}
