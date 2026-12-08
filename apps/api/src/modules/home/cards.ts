import type { MatchCardDto, SideDto } from '@rivala/shared';
import type { Prisma } from '../../db';

/** Prisma include that gives everything a match card needs. */
export const matchCardInclude = {
  sport: { select: { name: true, slug: true, icon: true } },
  tournament: { select: { name: true } },
  venue: { select: { name: true, city: { select: { name: true } } } },
  participants: {
    include: {
      player: { select: { rivalaId: true, user: { select: { username: true, profile: { select: { fullName: true, avatarUrl: true } } } } } },
      team: { select: { name: true, slug: true, logoUrl: true } },
    },
  },
  results: { where: { status: 'APPROVED' as const }, take: 1 },
} satisfies Prisma.MatchInclude;

export type MatchWithCard = Prisma.MatchGetPayload<{ include: typeof matchCardInclude }>;

function sideOf(m: MatchWithCard, side: 'HOME' | 'AWAY', score: number | null): SideDto {
  const ps = m.participants.filter((p) => p.side === side);
  const team = ps.find((p) => p.team)?.team;
  if (team) return { name: team.name, imageUrl: team.logoUrl, href: `/teams/${team.slug}`, score };
  const players = ps.filter((p) => p.player).map((p) => p.player!);
  if (players.length === 0) return { name: 'TBD', imageUrl: null, href: null, score };
  const name = players.map((p) => p.user?.profile?.fullName ?? p.rivalaId).join(' / ');
  const first = players[0];
  return {
    name,
    imageUrl: first.user?.profile?.avatarUrl ?? null,
    href: players.length === 1 && first.user ? `/players/${first.user.username}` : null,
    score,
  };
}

function scoreDetail(breakdown: unknown): string | null {
  if (!breakdown || typeof breakdown !== 'object') return null;
  const b = breakdown as { sets?: number[][]; frames?: number[][]; periods?: number[][] };
  const parts = b.sets ?? b.frames ?? b.periods;
  if (!Array.isArray(parts) || parts.length === 0) return null;
  return parts.map((p) => `${p[0]}-${p[1]}`).join(' ');
}

export function toMatchCard(m: MatchWithCard): MatchCardDto {
  const result = m.results[0];
  const live = (m.liveScore ?? {}) as { home?: number; away?: number; sets?: number[][] };
  const home = result ? result.homeScore : m.status === 'LIVE' ? (live.home ?? 0) : null;
  const away = result ? result.awayScore : m.status === 'LIVE' ? (live.away ?? 0) : null;
  return {
    id: m.id,
    sport: m.sport,
    status: m.status === 'CONFIRMED' ? 'SCHEDULED' : m.status,
    scheduledAt: m.scheduledAt.toISOString(),
    tournament: m.tournament?.name ?? null,
    venue: m.venue?.name ?? null,
    city: m.venue?.city?.name ?? null,
    home: sideOf(m, 'HOME', home),
    away: sideOf(m, 'AWAY', away),
    detail: scoreDetail(result?.breakdown ?? live),
  };
}
