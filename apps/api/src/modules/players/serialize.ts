import { readPrivacy, type PlayerSummaryDto, type PublicPlayerDto } from '@rivala/shared';
import type { Prisma } from '../../db';

/**
 * The only place public player JSON is built. Privacy is applied here: hidden fields are left
 * out of the object entirely, so no client can read them from the response.
 */

export const playerSummarySelect = {
  id: true,
  rivalaId: true,
  user: {
    select: {
      username: true,
      profile: { select: { fullName: true, avatarUrl: true, privacy: true, city: { select: { name: true } } } },
    },
  },
} satisfies Prisma.PlayerSelect;

export type PlayerSummaryRow = Prisma.PlayerGetPayload<{ select: typeof playerSummarySelect }>;

/** Profile links use the username; players without an account use their Rivala ID. */
export const handleOf = (p: { rivalaId: string; user: { username: string } | null }) => p.user?.username ?? p.rivalaId;

export function toPlayerSummary(p: PlayerSummaryRow): PlayerSummaryDto {
  const profile = p.user?.profile;
  const privacy = readPrivacy(profile?.privacy);
  return {
    id: p.id,
    rivalaId: p.rivalaId,
    handle: handleOf(p),
    fullName: profile?.fullName ?? p.rivalaId,
    avatarUrl: profile?.avatarUrl ?? null,
    city: privacy.showCity ? (profile?.city?.name ?? null) : null,
  };
}

export const publicPlayerInclude = {
  user: {
    select: {
      username: true,
      deletedAt: true,
      status: true,
      profile: {
        select: {
          fullName: true,
          avatarUrl: true,
          coverUrl: true,
          bio: true,
          dateOfBirth: true,
          privacy: true,
          city: { select: { name: true, country: { select: { name: true } } } },
          country: { select: { name: true } },
        },
      },
    },
  },
  sports: {
    where: { sport: { deletedAt: null, enabled: true } },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    include: {
      sport: {
        select: { id: true, slug: true, name: true, icon: true, type: true, sortOrder: true, registrationFields: { orderBy: { sortOrder: 'asc' } } },
      },
    },
  },
  teamMemberships: {
    orderBy: [{ leftAt: { sort: 'desc', nulls: 'first' } }, { joinedAt: 'desc' }],
    include: { team: { select: { slug: true, name: true, logoUrl: true, deletedAt: true, sport: { select: { slug: true, name: true } } } } },
  },
  _count: { select: { followers: true } },
} satisfies Prisma.PlayerInclude;

export type PublicPlayerRow = Prisma.PlayerGetPayload<{ include: typeof publicPlayerInclude }>;

/** Whole years between a date of birth and `now`. */
export function ageOn(dateOfBirth: Date, now = new Date()) {
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const m = now.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age;
}

/** Answers paired with their current field labels, in field order; answers to removed fields are dropped. */
export function labelledDetails(details: unknown, fields: { key: string; label: string }[]) {
  const answers = (details && typeof details === 'object' ? details : {}) as Record<string, unknown>;
  return fields
    .filter((f) => typeof answers[f.key] === 'string' || typeof answers[f.key] === 'number')
    .map((f) => ({ key: f.key, label: f.label, value: answers[f.key] as string | number }));
}

export function toPublicPlayer(p: PublicPlayerRow, viewer: { isSelf: boolean; following: boolean }, now = new Date()): PublicPlayerDto {
  const profile = p.user?.profile ?? null;
  const privacy = readPrivacy(profile?.privacy);
  const dto: PublicPlayerDto = {
    id: p.id,
    rivalaId: p.rivalaId,
    handle: handleOf(p),
    fullName: profile?.fullName ?? p.rivalaId,
    avatarUrl: profile?.avatarUrl ?? null,
    coverUrl: profile?.coverUrl ?? null,
    city: privacy.showCity ? (profile?.city?.name ?? null) : null,
    headline: p.headline,
    bio: profile?.bio ?? null,
    joinedAt: p.createdAt.toISOString(),
    sports: p.sports.map((ps) => ({
      sport: { id: ps.sport.id, slug: ps.sport.slug, name: ps.sport.name, icon: ps.sport.icon, type: ps.sport.type },
      isPrimary: ps.isPrimary,
      details: labelledDetails(ps.details, ps.sport.registrationFields),
    })),
    teams: p.teamMemberships.map((m) => ({
      team: { slug: m.team.slug, name: m.team.name, logoUrl: m.team.logoUrl, archived: Boolean(m.team.deletedAt) },
      sport: m.team.sport,
      role: m.role,
      number: m.number,
      position: m.position,
      joinedAt: m.joinedAt.toISOString(),
      leftAt: m.leftAt?.toISOString() ?? null,
    })),
    viewer,
  };
  // The country is shown even when the city is hidden: it is too broad to locate anyone.
  dto.country = profile?.city?.country.name ?? profile?.country?.name ?? null;
  if (privacy.showAge && profile?.dateOfBirth) dto.age = ageOn(profile.dateOfBirth, now);
  if (privacy.showFollowers) dto.followers = p._count.followers;
  return dto;
}
