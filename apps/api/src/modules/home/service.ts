import type {
  FeaturedPlayerDto,
  HomeDto,
  NewsCardDto,
  PlatformStatsDto,
  RankedPlayerDto,
  RankedTeamDto,
  TournamentCardDto,
  VenueCardDto,
} from '@rivala/shared';
import { readPrivacy } from '@rivala/shared';
import { prisma, type Prisma } from '../../db';
import { getSetting } from '../settings/service';
import { listPublicSports } from '../sports/service';
import { matchCardInclude, toMatchCard } from './cards';

const CACHE_MS = 60_000;
let cached: { at: number; value: HomeDto } | null = null;

export function invalidateHomeCache() {
  cached = null;
}

/** onSend hook for admin plugins whose writes change what the homepage shows. Runs before the reply leaves, so the next read is fresh. */
export async function clearHomeCacheOnWrite(req: { method: string }, _reply: unknown, payload: unknown) {
  if (req.method !== 'GET') invalidateHomeCache();
  return payload;
}

const ACTIVE_TOURNAMENT = ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS'] as const;
const UPCOMING_TOURNAMENT = ['UPCOMING', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED'] as const;
const sportSelect = { select: { name: true, slug: true, icon: true } } as const;

/** Players count when they have no account (imported/demo) or their account is live. */
const countablePlayer: Prisma.PlayerWhereInput = { OR: [{ userId: null }, { user: { deletedAt: null } }] };

export async function getPlatformStats(): Promise<PlatformStatsDto> {
  const [players, teams, completedMatches, activeTournaments, sports, cities] = await Promise.all([
    prisma.player.count({ where: countablePlayer }),
    prisma.team.count({ where: { deletedAt: null } }),
    prisma.match.count({ where: { status: 'COMPLETED' } }),
    prisma.tournament.count({ where: { deletedAt: null, status: { in: [...ACTIVE_TOURNAMENT] } } }),
    prisma.sport.count({ where: { enabled: true, deletedAt: null } }),
    prisma.city.count({
      where: {
        OR: [
          { profiles: { some: { user: { deletedAt: null } } } },
          { teams: { some: { deletedAt: null } } },
          { venues: { some: { deletedAt: null } } },
        ],
      },
    }),
  ]);
  return { players, teams, completedMatches, activeTournaments, sports, cities };
}

async function activeSeasonId(): Promise<string | null> {
  const season = await prisma.season.findFirst({ where: { status: 'ACTIVE' }, orderBy: { startsAt: 'desc' } });
  return season?.id ?? null;
}

const playerSelect = {
  id: true,
  rivalaId: true,
  headline: true,
  user: { select: { username: true, profile: { select: { fullName: true, avatarUrl: true, coverUrl: true, privacy: true, city: { select: { name: true } } } } } },
  teamMemberships: { where: { leftAt: null }, take: 1, select: { team: { select: { name: true } } } },
} satisfies Prisma.PlayerSelect;
type PlayerLite = Prisma.PlayerGetPayload<{ select: typeof playerSelect }>;

function playerSummary(p: PlayerLite) {
  return {
    id: p.id,
    rivalaId: p.rivalaId,
    username: p.user?.username ?? p.rivalaId.toLowerCase(),
    fullName: p.user?.profile?.fullName ?? p.rivalaId,
    avatarUrl: p.user?.profile?.avatarUrl ?? null,
    city: p.user?.profile && readPrivacy(p.user.profile.privacy).showCity ? (p.user.profile.city?.name ?? null) : null,
    team: p.teamMemberships[0]?.team.name ?? null,
  };
}

async function topPlayers(seasonId: string | null): Promise<RankedPlayerDto[]> {
  if (!seasonId) return [];
  const rows = await prisma.ranking.findMany({
    where: { seasonId, scope: 'GLOBAL', playerId: { not: null }, position: { lte: 5 }, sport: { enabled: true, deletedAt: null } },
    orderBy: [{ sport: { sortOrder: 'asc' } }, { position: 'asc' }],
    include: { sport: sportSelect, player: { select: playerSelect } },
  });
  return rows.map((r) => ({
    position: r.position!, // filtered to ranked rows above
    previousPosition: r.previousPosition,
    points: Math.round(r.points),
    wins: r.wins,
    losses: r.losses,
    matches: r.matches,
    player: playerSummary(r.player!),
    sport: r.sport,
  }));
}

async function topTeams(seasonId: string | null): Promise<RankedTeamDto[]> {
  if (!seasonId) return [];
  const rows = await prisma.ranking.findMany({
    where: { seasonId, scope: 'GLOBAL', teamId: { not: null }, position: { lte: 5 }, team: { deletedAt: null }, sport: { enabled: true, deletedAt: null } },
    orderBy: [{ sport: { sortOrder: 'asc' } }, { position: 'asc' }],
    include: { sport: sportSelect, team: { include: { city: { select: { name: true } } } } },
  });
  return rows.map((r) => ({
    position: r.position!, // filtered to ranked rows above
    previousPosition: r.previousPosition,
    points: Math.round(r.points),
    wins: r.wins,
    losses: r.losses,
    draws: r.draws,
    matches: r.matches,
    team: { id: r.team!.id, name: r.team!.name, slug: r.team!.slug, logoUrl: r.team!.logoUrl, city: r.team!.city?.name ?? null },
    sport: r.sport,
  }));
}

async function upcomingTournaments(featuredIds: string[]): Promise<TournamentCardDto[]> {
  const rows = await prisma.tournament.findMany({
    where: { deletedAt: null, status: { in: [...UPCOMING_TOURNAMENT] }, startsAt: { gte: new Date(Date.now() - 86400000) } },
    orderBy: { startsAt: 'asc' },
    take: 12,
    include: {
      sport: sportSelect,
      venue: { select: { name: true } },
      city: { select: { name: true } },
      _count: { select: { participants: { where: { status: 'APPROVED' } } } },
    },
  });
  const rank = (id: string) => (featuredIds.includes(id) ? featuredIds.indexOf(id) : featuredIds.length);
  return rows
    .sort((a, b) => rank(a.id) - rank(b.id))
    .slice(0, 6)
    .map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      status: t.status,
      format: t.format,
      startsAt: t.startsAt.toISOString(),
      coverUrl: t.coverUrl,
      sport: t.sport,
      venue: t.venue?.name ?? null,
      city: t.city?.name ?? null,
      prizePool: t.prizePool,
      participants: t._count.participants,
      maxParticipants: t.maxParticipants,
    }));
}

async function featuredPlayer(playerId: string | null, seasonId: string | null): Promise<FeaturedPlayerDto | null> {
  let player = playerId ? await prisma.player.findFirst({ where: { id: playerId, ...countablePlayer }, select: playerSelect }) : null;
  let ranking = player && seasonId
    ? await prisma.ranking.findFirst({ where: { playerId: player.id, seasonId, scope: 'GLOBAL' }, orderBy: { position: 'asc' }, include: { sport: sportSelect } })
    : null;
  if (!player && seasonId) {
    // Fallback: the best-ranked player of the active season.
    ranking = await prisma.ranking.findFirst({
      where: { seasonId, scope: 'GLOBAL', playerId: { not: null }, position: { not: null }, sport: { enabled: true, deletedAt: null } },
      orderBy: [{ position: 'asc' }, { points: 'desc' }],
      include: { sport: sportSelect },
    });
    if (ranking) player = await prisma.player.findUnique({ where: { id: ranking.playerId! }, select: playerSelect });
  }
  if (!player) return null;
  const s = playerSummary(player);
  const played = (ranking?.wins ?? 0) + (ranking?.losses ?? 0) + (ranking?.draws ?? 0);
  return {
    ...s,
    coverUrl: player.user?.profile?.coverUrl ?? null,
    headline: player.headline,
    sport: ranking?.sport ?? null,
    stats: {
      position: ranking?.position ?? null,
      points: Math.round(ranking?.points ?? 0),
      wins: ranking?.wins ?? 0,
      losses: ranking?.losses ?? 0,
      winRate: played ? Math.round(((ranking?.wins ?? 0) / played) * 100) : 0,
    },
  };
}

async function featuredVenues(ids: string[]): Promise<VenueCardDto[]> {
  const include = { city: { select: { name: true } }, sports: { include: { sport: { select: { name: true } } } } } as const;
  let rows = ids.length ? await prisma.venue.findMany({ where: { id: { in: ids }, deletedAt: null }, include }) : [];
  rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  if (rows.length === 0) {
    rows = await prisma.venue.findMany({ where: { deletedAt: null }, orderBy: [{ verified: 'desc' }, { createdAt: 'asc' }], take: 4, include });
  }
  return rows.map((v) => ({
    id: v.id,
    name: v.name,
    slug: v.slug,
    coverUrl: v.coverUrl,
    logoUrl: v.logoUrl,
    city: v.city?.name ?? null,
    verified: v.verified,
    sports: v.sports.map((s) => s.sport.name),
  }));
}

async function latestNews(): Promise<NewsCardDto[]> {
  const rows = await prisma.newsArticle.findMany({
    where: { deletedAt: null, status: 'PUBLISHED', publishedAt: { lte: new Date() } },
    orderBy: { publishedAt: 'desc' },
    take: 4,
    include: { category: { select: { name: true } }, author: { select: { profile: { select: { fullName: true } } } } },
  });
  return rows.map((n) => ({
    id: n.id,
    title: n.title,
    slug: n.slug,
    excerpt: n.excerpt,
    coverUrl: n.coverUrl,
    category: n.category.name,
    publishedAt: n.publishedAt!.toISOString(),
    author: n.author?.profile?.fullName ?? null,
  }));
}

export async function getHome(): Promise<HomeDto> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const [homepage, seasonId] = await Promise.all([getSetting('homepage'), activeSeasonId()]);
  const enabledSport = { sport: { enabled: true, deletedAt: null } };
  const [sports, live, recent, players, teams, tournaments, featured, venues, news, stats] = await Promise.all([
    listPublicSports(),
    prisma.match.findMany({ where: { status: 'LIVE', ...enabledSport }, orderBy: { startedAt: 'desc' }, take: 6, include: matchCardInclude }),
    prisma.match.findMany({ where: { status: 'COMPLETED', ...enabledSport }, orderBy: [{ endedAt: 'desc' }, { scheduledAt: 'desc' }], take: 8, include: matchCardInclude }),
    topPlayers(seasonId),
    topTeams(seasonId),
    upcomingTournaments(homepage.featuredTournamentIds),
    featuredPlayer(homepage.featuredPlayerId, seasonId),
    featuredVenues(homepage.featuredVenueIds),
    latestNews(),
    getPlatformStats(),
  ]);
  const value: HomeDto = {
    banners: homepage.banners,
    sports,
    liveMatches: live.map(toMatchCard),
    topPlayers: players,
    topTeams: teams,
    upcomingTournaments: tournaments,
    featuredPlayer: featured,
    recentResults: recent.map(toMatchCard),
    featuredVenues: venues,
    latestNews: news,
    stats,
  };
  cached = { at: Date.now(), value };
  return value;
}
