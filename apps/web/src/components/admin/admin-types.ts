import type { PlayerSummaryDto, PublicPlayerDto } from '@rivala/shared';

/** Shapes the admin endpoints return for phase 2 screens. */
export type AdminPlayerRow = {
  id: string;
  rivalaId: string;
  userId: string | null;
  username: string | null;
  email: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | null;
  fullName: string;
  avatarUrl: string | null;
  city: string | null;
  sports: number;
  teams: number;
  isDemo: boolean;
  createdAt: string;
};

export type AdminPlayer = PublicPlayerDto & {
  private: {
    userId: string | null;
    email: string | null;
    phone: string | null;
    status: string | null;
    dateOfBirth: string | null;
  };
};

export type AdminTeamRow = {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  sport: { slug: string; name: string };
  city: string | null;
  members: number;
  captain: PlayerSummaryDto | null;
  archived: boolean;
  isDemo: boolean;
  createdAt: string;
};

export type SeasonStatus = 'DRAFT' | 'ACTIVE' | 'CLOSED' | 'ARCHIVED';

export type AdminSeason = {
  id: string;
  name: string;
  slug: string;
  startsAt: string;
  endsAt: string;
  status: SeasonStatus;
  carryover: { reset: 'soft' | 'hard' | 'none'; carryoverPercent: number };
  matches: number;
  rankings: number;
};

export type RankingHistoryRow = {
  id: string;
  at: string;
  sport: string | null;
  season: string;
  player: PlayerSummaryDto | null;
  team: { slug: string; name: string } | null;
  pointsBefore: number;
  pointsAfter: number;
  positionBefore: number | null;
  positionAfter: number | null;
  kind: 'match' | 'carryover' | 'adjustment';
  reason: string;
  actor: string | null;
};
