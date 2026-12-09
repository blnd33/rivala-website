import { prisma } from '../src/db';
import type { Prisma } from '../src/generated/prisma/client';

/** Small factories for players, sports, seasons and results used by the Phase 2 tests. */

let n = 0;
const next = () => (n += 1);

export async function createCities() {
  const iraq = await prisma.country.upsert({ where: { code: 'IQ' }, update: {}, create: { name: 'Iraq', code: 'IQ' } });
  const duhok = await prisma.city.upsert({ where: { slug: 'duhok' }, update: {}, create: { name: 'Duhok', slug: 'duhok', countryId: iraq.id } });
  const erbil = await prisma.city.upsert({ where: { slug: 'erbil' }, update: {}, create: { name: 'Erbil', slug: 'erbil', countryId: iraq.id } });
  return { iraq, duhok, erbil };
}

export async function createSport(opts: {
  slug?: string;
  type?: 'INDIVIDUAL' | 'DOUBLES' | 'TEAM';
  teamSize?: number;
  method?: 'ELO' | 'SEASONAL' | 'PERFORMANCE' | 'TOURNAMENT_POINTS';
  parameters?: Record<string, unknown>;
  minMatches?: number;
  countFriendlies?: boolean;
  fields?: { key: string; label: string; type: 'TEXT' | 'SELECT' | 'NUMBER'; options?: string[]; required?: boolean }[];
} = {}) {
  const i = next();
  return prisma.sport.create({
    data: {
      name: `Sport ${i}`,
      slug: opts.slug ?? `sport-${i}`,
      type: opts.type ?? 'INDIVIDUAL',
      teamSize: opts.teamSize ?? (opts.type === 'TEAM' ? 7 : opts.type === 'DOUBLES' ? 2 : 1),
      icon: 'trophy',
      rankingRules: {
        create: {
          method: opts.method ?? 'ELO',
          parameters: (opts.parameters ?? { initial: 1200, kFactor: 32 }) as Prisma.InputJsonValue,
          minMatches: opts.minMatches ?? 0,
          countFriendlies: opts.countFriendlies ?? false,
        },
      },
      registrationFields: {
        create: (opts.fields ?? []).map((f, sortOrder) => ({ ...f, options: f.options ?? [], required: f.required ?? false, sortOrder })),
      },
    },
  });
}

export async function createSeason(opts: { status?: 'DRAFT' | 'ACTIVE' | 'CLOSED' | 'ARCHIVED'; startsAt?: Date; endsAt?: Date; slug?: string } = {}) {
  const i = next();
  return prisma.season.create({
    data: {
      name: `Season ${i}`,
      slug: opts.slug ?? `season-${i}`,
      startsAt: opts.startsAt ?? new Date('2026-01-01T00:00:00Z'),
      endsAt: opts.endsAt ?? new Date('2026-12-31T23:59:59Z'),
      status: opts.status ?? 'ACTIVE',
      carryover: { reset: 'soft', carryoverPercent: 50 },
    },
  });
}

/** A player with a user and profile, optionally in a city. */
export async function createPlayer(opts: { cityId?: string | null; showCity?: boolean; name?: string } = {}) {
  const i = next();
  const user = await prisma.user.create({
    data: {
      email: `p${i}_${Date.now() % 100000}@example.com`,
      username: `p${i}_${Date.now() % 100000}`,
      passwordHash: 'x',
      profile: { create: { fullName: opts.name ?? `Player ${i}`, cityId: opts.cityId ?? null, privacy: { showAge: false, showCity: opts.showCity ?? true, showFollowers: true } } },
      player: { create: {} },
    },
    include: { player: true },
  });
  return user.player!;
}

export async function createTeam(sportId: string, opts: { cityId?: string | null; name?: string } = {}) {
  const i = next();
  return prisma.team.create({ data: { name: opts.name ?? `Team ${i}`, slug: `team-${i}-${Date.now() % 100000}`, sportId, cityId: opts.cityId ?? null } });
}

let minute = 0;

/** A completed match with an APPROVED result. Timestamps increase so ordering is deterministic. */
export async function createResult(opts: {
  sportId: string;
  seasonId?: string | null;
  home: string[];
  away: string[];
  teams?: boolean;
  winner: 'HOME' | 'AWAY' | null;
  homeScore?: number;
  awayScore?: number;
  kind?: 'COMPETITIVE' | 'FRIENDLY';
  at?: Date;
}) {
  minute += 1;
  const at = opts.at ?? new Date(Date.UTC(2026, 5, 1, 0, minute));
  const key = opts.teams ? 'teamId' : 'playerId';
  const match = await prisma.match.create({
    data: {
      sportId: opts.sportId,
      seasonId: opts.seasonId ?? null,
      kind: opts.kind ?? 'COMPETITIVE',
      status: 'COMPLETED',
      scheduledAt: at,
      startedAt: at,
      endedAt: at,
      participants: {
        create: [
          ...opts.home.map((id) => ({ side: 'HOME' as const, [key]: id })),
          ...opts.away.map((id) => ({ side: 'AWAY' as const, [key]: id })),
        ],
      },
    },
  });
  const homeScore = opts.homeScore ?? (opts.winner === 'HOME' ? 1 : opts.winner === null ? 1 : 0);
  const awayScore = opts.awayScore ?? (opts.winner === 'AWAY' ? 1 : opts.winner === null ? 1 : 0);
  return prisma.matchResult.create({
    data: { matchId: match.id, status: 'APPROVED', winnerSide: opts.winner, homeScore, awayScore, approvedAt: at, approvedKey: match.id },
    include: { match: true },
  });
}
