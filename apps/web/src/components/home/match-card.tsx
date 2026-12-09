import type { MatchCardDto, SideDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';

/** "Tournament · Venue · date" line under a match card. */
export function matchMeta(m: MatchCardDto, locale: string) {
  return [m.tournament, m.venue ?? m.city, formatDateTime(m.scheduledAt, locale)].filter(Boolean).join(' · ');
}

function winner(match: MatchCardDto): 'home' | 'away' | null {
  if (match.status !== 'COMPLETED' || match.home.score === null || match.away.score === null) return null;
  if (match.home.score === match.away.score) return null;
  return match.home.score > match.away.score ? 'home' : 'away';
}

function SideRow({ side, tone, dim, strong }: { side: SideDto; tone: 'home' | 'away'; dim: boolean; strong: boolean }) {
  return (
    <div className="relative flex items-center gap-3 py-2 ps-3.5">
      <span aria-hidden className={cn('absolute inset-y-1.5 start-0 w-1 rounded-full', tone === 'home' ? 'bg-accent' : 'bg-away')} />
      <Avatar name={side.name} src={side.imageUrl} size="xs" />
      <span className={cn('min-w-0 flex-1 truncate text-sm font-semibold', dim ? 'text-muted' : 'text-fg')}>{side.name}</span>
      <span
        className={cn(
          'font-display text-2xl font-bold leading-none tabular',
          strong ? (tone === 'home' ? 'text-accent-text' : 'text-fg') : dim ? 'text-muted' : 'text-fg',
        )}
      >
        {side.score ?? '–'}
      </span>
    </div>
  );
}

/** Red for the home side, steel-teal for the away side: the two rivals of every card. */
export function MatchCard({ match, liveLabel, finalLabel, meta }: { match: MatchCardDto; liveLabel: string; finalLabel: string; meta: string }) {
  const won = winner(match);
  return (
    <article className="flex h-full flex-col rounded-lg border border-line bg-surface p-4">
      <header className="mb-2 flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
          <SportIcon icon={match.sport.icon} className="size-4 text-fg" />
          <span className="truncate">{match.sport.name}</span>
        </span>
        {match.status === 'LIVE' ? <Badge tone="live">{liveLabel}</Badge> : <Badge>{finalLabel}</Badge>}
      </header>
      <div className="divide-y divide-line/60">
        <SideRow side={match.home} tone="home" dim={won === 'away'} strong={won === 'home' || match.status === 'LIVE'} />
        <SideRow side={match.away} tone="away" dim={won === 'home'} strong={won === 'away'} />
      </div>
      <footer className="mt-auto pt-3 text-xs text-muted">
        {match.detail ? (
          <p className="mb-1 font-semibold text-fg/80 tabular" dir="ltr">
            {match.detail}
          </p>
        ) : null}
        <p className="truncate">{meta}</p>
      </footer>
    </article>
  );
}
