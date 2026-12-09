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
  /** The upload size limit, so forms can refuse an oversized image before sending it. */
  uploads: { maxBytes: number };
  flags: Record<string, boolean>;
}

// ── Phase 2: players, teams, rankings ──

export interface PlayerSummaryDto {
  id: string;
  rivalaId: string;
  /** Used in profile links: /players/<handle>. */
  handle: string;
  fullName: string;
  avatarUrl: string | null;
  /** Null when the player hides their city. */
  city: string | null;
}

export interface PlayerSportDto {
  sport: { id: string; slug: string; name: string; icon: string; type: 'INDIVIDUAL' | 'DOUBLES' | 'TEAM' };
  isPrimary: boolean;
  /** Registration answers with the field labels at the time of reading. */
  details: { key: string; label: string; value: string | number }[];
}

export interface PlayerTeamDto {
  team: { slug: string; name: string; logoUrl: string | null; archived: boolean };
  sport: { slug: string; name: string };
  role: 'CAPTAIN' | 'VICE_CAPTAIN' | 'MEMBER';
  number: number | null;
  position: string | null;
  joinedAt: string;
  leftAt: string | null;
}

/** A player as anyone may see them. Hidden fields are left out, not set to null. */
export interface PublicPlayerDto extends PlayerSummaryDto {
  headline: string | null;
  bio: string | null;
  coverUrl: string | null;
  country?: string | null;
  age?: number;
  followers?: number;
  joinedAt: string;
  sports: PlayerSportDto[];
  teams: PlayerTeamDto[];
  viewer: { isSelf: boolean; following: boolean };
}

export interface PlayerCardDto extends PlayerSummaryDto {
  sport: { slug: string; name: string; icon: string } | null;
  ranking: { position: number | null; points: number; provisional: boolean } | null;
}

export interface ScopeRankingDto {
  scope: 'GLOBAL' | 'COUNTRY' | 'CITY';
  /** Country or city name; null for global. */
  label: string | null;
  position: number | null;
  previousPosition: number | null;
  points: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  provisional: boolean;
}

export interface RankingPointDto {
  at: string;
  points: number;
  position: number | null;
  kind: 'match' | 'carryover' | 'adjustment';
  reason: string | null;
}

export interface PlayerSportDetailDto {
  sport: { slug: string; name: string; icon: string; type: 'INDIVIDUAL' | 'DOUBLES' | 'TEAM' };
  season: { slug: string; name: string; status: string } | null;
  rankings: ScopeRankingDto[];
  history: RankingPointDto[];
  stats: { key: string; label: string; unit: string | null; value: number }[];
  recentResults: MatchCardDto[];
}

export interface RankingRowDto {
  position: number | null;
  previousPosition: number | null;
  points: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  provisional: boolean;
  player?: PlayerSummaryDto;
  team?: { id: string; slug: string; name: string; logoUrl: string | null; city: string | null };
}

export interface RankingTableDto {
  sport: { slug: string; name: string; icon: string; type: 'INDIVIDUAL' | 'DOUBLES' | 'TEAM' };
  season: { slug: string; name: string; status: string } | null;
  scope: 'GLOBAL' | 'COUNTRY' | 'CITY';
  ref: { slug: string; name: string } | null;
  subject: 'player' | 'team';
  rows: RankingRowDto[];
}

export type TeamRoleKey = 'CAPTAIN' | 'VICE_CAPTAIN' | 'MEMBER';

export interface TeamCardDto {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  city: string | null;
  sport: { slug: string; name: string; icon: string };
  members: number;
  ranking: { position: number | null; points: number; provisional: boolean } | null;
}

export interface TeamMemberDto {
  id: string;
  player: PlayerSummaryDto;
  role: TeamRoleKey;
  number: number | null;
  position: string | null;
  joinedAt: string;
  leftAt: string | null;
}

export interface TeamDto extends Omit<TeamCardDto, 'members'> {
  cityId: string | null;
  sportId: string;
  coverUrl: string | null;
  description: string | null;
  archived: boolean;
  createdAt: string;
  rosterLimit: number;
  roster: TeamMemberDto[];
  former: TeamMemberDto[];
  rankings: ScopeRankingDto[];
  recentResults: MatchCardDto[];
  viewer: {
    role: TeamRoleKey | null;
    canManage: boolean;
    isCaptain: boolean;
    /** The viewer's pending request to join, or invitation from this team. */
    pending: { id: string; kind: 'INVITE' | 'REQUEST' } | null;
    canRequest: boolean;
  };
}

export interface TeamInvitationDto {
  id: string;
  kind: 'INVITE' | 'REQUEST';
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  message: string | null;
  createdAt: string;
  expiresAt: string;
  team: { id: string; slug: string; name: string; logoUrl: string | null; sport: { slug: string; name: string } };
  player: PlayerSummaryDto;
}

/** A sport with the questions it asks players who join it (GET /sports/:slug). */
export interface SportWithFieldsDto extends SportDto {
  registrationFields: { key: string; label: string; type: 'TEXT' | 'SELECT' | 'NUMBER'; options: string[]; required: boolean }[];
}

/** The signed-in player's own profile (GET /me/profile). */
export interface OwnProfileDto {
  rivalaId: string | null;
  handle: string;
  fullName: string;
  headline: string | null;
  bio: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  dateOfBirth: string | null;
  city: { id: string; name: string; slug: string } | null;
  privacy: { showAge: boolean; showCity: boolean; showFollowers: boolean };
}

/** One of the signed-in player's sports with their raw answers (GET /me/sports). */
export interface OwnSportDto {
  sport: { id: string; slug: string; name: string; icon: string; type: 'INDIVIDUAL' | 'DOUBLES' | 'TEAM'; enabled: boolean };
  isPrimary: boolean;
  answers: Record<string, string | number>;
  details: { key: string; label: string; value: string | number }[];
  /** False when the sport gained a required question since the player answered. */
  complete: boolean;
}

/** The signed-in player's teams and open offers (GET /me/teams). */
export interface MyTeamsDto {
  memberships: {
    id: string;
    role: TeamRoleKey;
    number: number | null;
    position: string | null;
    joinedAt: string;
    team: { id: string; slug: string; name: string; logoUrl: string | null; sport: { slug: string; name: string; icon: string } };
  }[];
  invitations: TeamInvitationDto[];
  requests: TeamInvitationDto[];
  /** Offers waiting on teams the viewer captains or vice-captains. */
  teamInbox: TeamInvitationDto[];
}
