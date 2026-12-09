'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { RankedPlayerDto, RankedTeamDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { Avatar } from '@/components/ui/avatar';
import { RankMovement } from '@/components/ui/rank-movement';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

type Row = {
  key: string;
  position: number;
  previous: number | null;
  name: string;
  sub: string | null;
  /** Profile link; null while that module is off. */
  href: string | null;
  image: string | null;
  record: string;
  points: number;
  sport: { name: string; slug: string; icon: string };
};

function SportFilter({ sports, active, onChange }: { sports: Row['sport'][]; active: string; onChange: (slug: string) => void }) {
  return (
    <div role="tablist" className="no-scrollbar -mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {sports.map((s) => (
        <button
          key={s.slug}
          type="button"
          role="tab"
          aria-selected={s.slug === active}
          onClick={() => onChange(s.slug)}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors',
            s.slug === active ? 'border-accent bg-accent text-white' : 'border-line text-muted hover:border-line-strong hover:text-fg',
          )}
        >
          <SportIcon icon={s.icon} className="size-3.5" />
          {s.name}
        </button>
      ))}
    </div>
  );
}

function Board({ rows, pointsLabel, newLabel }: { rows: Row[]; pointsLabel: string; newLabel: string }) {
  const locale = useLocale();
  return (
    <ol className="overflow-hidden rounded-lg border border-line bg-surface">
      {rows.map((r) => (
        <li
          key={r.key}
          className={cn('flex items-center gap-3 border-b border-line/70 px-3 py-3 last:border-b-0 sm:gap-4 sm:px-4', r.position === 1 && 'bg-accent/[0.07]')}
        >
          <span
            className={cn(
              'w-8 text-center font-display text-3xl font-extrabold leading-none tabular',
              r.position === 1 ? 'text-accent-text' : 'text-fg',
            )}
          >
            {r.position}
          </span>
          <RankMovement position={r.position} previous={r.previous} newLabel={newLabel} className="w-7" />
          <Avatar name={r.name} src={r.image} size="sm" side={r.position === 1 ? 'home' : undefined} />
          <div className="min-w-0 flex-1">
            {r.href ? (
              <Link href={r.href} className="block truncate font-semibold text-fg hover:underline">
                {r.name}
              </Link>
            ) : (
              <p className="truncate font-semibold text-fg">{r.name}</p>
            )}
            <p className="truncate text-xs text-muted">{[r.sub, r.record].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="text-end">
            <p className="font-display text-xl font-bold leading-none tabular text-fg">{formatNumber(r.points, locale)}</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-muted">{pointsLabel}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function useSportGroups(rows: Row[]) {
  return useMemo(() => {
    const sports: Row['sport'][] = [];
    for (const r of rows) if (!sports.some((s) => s.slug === r.sport.slug)) sports.push(r.sport);
    return sports;
  }, [rows]);
}

export function PlayerBoard({ players, linked = false }: { players: RankedPlayerDto[]; linked?: boolean }) {
  const t = useTranslations('home');
  const rows: Row[] = players.map((p) => ({
    key: `${p.sport.slug}-${p.player.id}`,
    position: p.position,
    previous: p.previousPosition,
    name: p.player.fullName,
    sub: p.player.city,
    href: linked ? `/players/${p.player.username}` : null,
    image: p.player.avatarUrl,
    record: t('topPlayers.record', { wins: p.wins, losses: p.losses }),
    points: p.points,
    sport: p.sport,
  }));
  const sports = useSportGroups(rows);
  const [active, setActive] = useState(sports[0]?.slug ?? '');
  return (
    <>
      <SportFilter sports={sports} active={active} onChange={setActive} />
      <Board rows={rows.filter((r) => r.sport.slug === active)} pointsLabel={t('topPlayers.points')} newLabel={t('new')} />
    </>
  );
}

export function TeamBoard({ teams, linked = false }: { teams: RankedTeamDto[]; linked?: boolean }) {
  const t = useTranslations('home');
  const rows: Row[] = teams.map((r) => ({
    key: `${r.sport.slug}-${r.team.id}`,
    position: r.position,
    previous: r.previousPosition,
    name: r.team.name,
    sub: r.team.city,
    href: linked ? `/teams/${r.team.slug}` : null,
    image: r.team.logoUrl,
    record: t('topTeams.record', { wins: r.wins, draws: r.draws, losses: r.losses }),
    points: r.points,
    sport: r.sport,
  }));
  const sports = useSportGroups(rows);
  const [active, setActive] = useState(sports[0]?.slug ?? '');
  return (
    <>
      <SportFilter sports={sports} active={active} onChange={setActive} />
      <Board rows={rows.filter((r) => r.sport.slug === active)} pointsLabel={t('topPlayers.points')} newLabel={t('new')} />
    </>
  );
}
