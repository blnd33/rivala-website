/** Wire types shared by the API and its clients (web now, mobile later). */

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface ApiSuccess<T> {
  data: T;
  meta?: PageMeta;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export interface MeDto {
  id: string;
  username: string;
  email: string;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  locale: string;
  theme: string;
  rivalaId: string | null;
  profile: {
    fullName: string;
    avatarUrl: string | null;
    bio: string | null;
    city: string | null;
    country: string | null;
  } | null;
  roles: string[];
  permissions: string[];
}

export interface SportDto {
  id: string;
  name: string;
  slug: string;
  type: 'INDIVIDUAL' | 'DOUBLES' | 'TEAM';
  teamSize: number;
  icon: string;
  coverUrl: string | null;
  description: string | null;
}

export interface SideDto {
  name: string;
  imageUrl: string | null;
  href: string | null;
  score: number | null;
}

export interface MatchCardDto {
  id: string;
  sport: { name: string; slug: string; icon: string };
  status: 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'CANCELLED';
  scheduledAt: string;
  tournament: string | null;
  venue: string | null;
  city: string | null;
  home: SideDto;
  away: SideDto;
  /** Sport-specific score summary such as "6-4 3-6 7-5" */
  detail: string | null;
}

export interface RankedPlayerDto {
  position: number;
  previousPosition: number | null;
  points: number;
  wins: number;
  losses: number;
  matches: number;
  player: {
    id: string;
    rivalaId: string;
    username: string;
    fullName: string;
    avatarUrl: string | null;
    city: string | null;
    team: string | null;
  };
  sport: { name: string; slug: string; icon: string };
}

export interface RankedTeamDto {
  position: number;
  previousPosition: number | null;
  points: number;
  wins: number;
  losses: number;
  draws: number;
  matches: number;
  team: { id: string; name: string; slug: string; logoUrl: string | null; city: string | null };
  sport: { name: string; slug: string; icon: string };
}

export interface TournamentCardDto {
  id: string;
  name: string;
  slug: string;
  status: string;
  format: string;
  startsAt: string;
  coverUrl: string | null;
  sport: { name: string; slug: string; icon: string };
  venue: string | null;
  city: string | null;
  prizePool: string | null;
  participants: number;
  maxParticipants: number;
}

export interface VenueCardDto {
  id: string;
  name: string;
  slug: string;
  coverUrl: string | null;
  logoUrl: string | null;
  city: string | null;
  verified: boolean;
  sports: string[];
}

export interface NewsCardDto {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  coverUrl: string | null;
  category: string;
  publishedAt: string;
  author: string | null;
}

export interface FeaturedPlayerDto {
  id: string;
  rivalaId: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  city: string | null;
  team: string | null;
  headline: string | null;
  sport: { name: string; slug: string; icon: string } | null;
  stats: { position: number | null; points: number; wins: number; losses: number; winRate: number };
}

export interface PlatformStatsDto {
  players: number;
  teams: number;
  completedMatches: number;
  activeTournaments: number;
  sports: number;
  cities: number;
}

export interface HeroBannerDto {
  imageUrl: string;
  alt: string;
}

export interface HomeDto {
  banners: HeroBannerDto[];
  sports: SportDto[];
  liveMatches: MatchCardDto[];
  topPlayers: RankedPlayerDto[];
  topTeams: RankedTeamDto[];
  upcomingTournaments: TournamentCardDto[];
  featuredPlayer: FeaturedPlayerDto | null;
  recentResults: MatchCardDto[];
  featuredVenues: VenueCardDto[];
  latestNews: NewsCardDto[];
  stats: PlatformStatsDto;
}

export interface PublicSettingsDto {
  branding: { name: string; slogan: string; logoUrl: string | null; faviconUrl: string | null };
  contact: { email: string | null; phone: string | null; address: string | null };
  socials: { platform: string; url: string }[];
  seo: { title: string; description: string };
  maintenance: { enabled: boolean; message: string };
  locales: string[];
  flags: Record<string, boolean>;
}
