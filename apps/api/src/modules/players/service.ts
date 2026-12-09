import {
  buildRegistrationDetailsSchema,
  readPrivacy,
  type OwnProfileDto,
  type OwnSportDto,
  type PlayerCardDto,
  type PlayerSportDetailDto,
  type ProfileUpdate,
  type RankingPointDto,
  type ScopeRankingDto,
} from '@rivala/shared';
import { prisma, type Prisma } from '../../db';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';
import { skipTake } from '../../lib/http';
import { matchCardInclude, toMatchCard } from '../home/cards';
import { getSetting } from '../settings/service';
import { syncSubjectScopes } from '../rankings/engine';
import { ageOn, labelledDetails, playerSummarySelect, publicPlayerInclude, toPlayerSummary, toPublicPlayer } from './serialize';

type Actor = { id: string; ip?: string };

/** Players anyone can see: no account (demo/imported) or an active, undeleted one. */
export const visiblePlayer: Prisma.PlayerWhereInput = {
  OR: [{ userId: null }, { user: { deletedAt: null, status: 'ACTIVE' } }],
};

/** Finds a player by profile handle: a username or a Rivala ID. */
export function handleWhere(handle: string): Prisma.PlayerWhereInput {
  return /^rvl-\d+$/i.test(handle) ? { rivalaId: handle.toUpperCase() } : { user: { username: handle.toLowerCase() } };
}

async function findVisible(handle: string) {
  const player = await prisma.player.findFirst({ where: { AND: [handleWhere(handle), visiblePlayer] }, select: { id: true, userId: true } });
  if (!player) throw notFound('Player');
  return player;
}

const activeSeason = () => prisma.season.findFirst({ where: { status: 'ACTIVE' }, select: { id: true, slug: true, name: true, status: true } });

export async function listPlayers(q: { sport?: string; city?: string; country?: string; q?: string; page: number; pageSize: number }) {
  const and: Prisma.PlayerWhereInput[] = [visiblePlayer, { sports: { some: q.sport ? { sport: { slug: q.sport, enabled: true, deletedAt: null } } : { sport: { enabled: true, deletedAt: null } } } }];
  if (q.city) {
    // Players who hide their city are never found by it.
    and.push({ user: { profile: { city: { slug: q.city }, NOT: { privacy: { path: ['showCity'], equals: false } } } } });
  }
  if (q.country) and.push({ user: { profile: { OR: [{ city: { country: { code: q.country.toUpperCase() } } }, { country: { code: q.country.toUpperCase() } }] } } });
  if (q.q) {
    const term = q.q.trim();
    and.push({
      OR: [
        { rivalaId: term.toUpperCase() },
        { user: { username: { contains: term.toLowerCase() } } },
        { user: { profile: { fullName: { contains: term, mode: 'insensitive' } } } },
      ],
    });
  }
  const where: Prisma.PlayerWhereInput = { AND: and };
  const season = await activeSeason();
  const [total, rows] = await Promise.all([
    prisma.player.count({ where }),
    prisma.player.findMany({
      where,
      orderBy: [{ user: { profile: { fullName: 'asc' } } }, { rivalaId: 'asc' }],
      ...skipTake(q),
      select: {
        ...playerSummarySelect,
        sports: {
          where: q.sport ? { sport: { slug: q.sport } } : { sport: { enabled: true, deletedAt: null } },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          take: 1,
          select: { sport: { select: { id: true, slug: true, name: true, icon: true } } },
        },
      },
    }),
  ]);
  const rankings = season
    ? await prisma.ranking.findMany({
        where: { seasonId: season.id, scope: 'GLOBAL', OR: rows.filter((r) => r.sports[0]).map((r) => ({ playerId: r.id, sportId: r.sports[0].sport.id })) },
        select: { playerId: true, sportId: true, position: true, points: true, provisional: true },
      })
    : [];
  const items: PlayerCardDto[] = rows.map((r) => {
    const sport = r.sports[0]?.sport ?? null;
    const rank = sport ? rankings.find((x) => x.playerId === r.id && x.sportId === sport.id) : undefined;
    return {
      ...toPlayerSummary(r),
      sport: sport ? { slug: sport.slug, name: sport.name, icon: sport.icon } : null,
      ranking: rank ? { position: rank.position, points: Math.round(rank.points), provisional: rank.provisional } : null,
    };
  });
  return { items, total };
}

export async function getPublicPlayer(handle: string, viewerUserId: string | null) {
  const found = await findVisible(handle);
  const player = await prisma.player.findUniqueOrThrow({ where: { id: found.id }, include: publicPlayerInclude });
  const following = viewerUserId
    ? Boolean(await prisma.follower.findUnique({ where: { userId_playerId: { userId: viewerUserId, playerId: player.id } } }))
    : false;
  return toPublicPlayer(player, { isSelf: Boolean(viewerUserId && viewerUserId === player.userId), following });
}

function historyKind(h: { matchId: string | null; reason: string }): RankingPointDto['kind'] {
  if (h.matchId) return 'match';
  return h.reason.startsWith('carryover:') ? 'carryover' : 'adjustment';
}

export async function getPlayerSport(handle: string, sportSlug: string, seasonSlug?: string): Promise<PlayerSportDetailDto> {
  const found = await findVisible(handle);
  const sport = await prisma.sport.findFirst({
    where: { slug: sportSlug, deletedAt: null, enabled: true },
    include: { statDefinitions: { orderBy: { sortOrder: 'asc' } } },
  });
  if (!sport) throw notFound('Sport');
  const season = seasonSlug
    ? await prisma.season.findFirst({ where: { slug: seasonSlug, status: { in: ['ACTIVE', 'CLOSED'] } }, select: { id: true, slug: true, name: true, status: true } })
    : await activeSeason();
  if (seasonSlug && !season) throw notFound('Season');

  const profile = await prisma.userProfile.findFirst({
    where: { user: { player: { id: found.id } } },
    select: { privacy: true, cityId: true, countryId: true, city: { select: { name: true, countryId: true, country: { select: { name: true } } } }, country: { select: { name: true } } },
  });
  const showCity = readPrivacy(profile?.privacy).showCity;
  const cityId = profile?.cityId ?? null;
  const countryId = profile?.city?.countryId ?? profile?.countryId ?? null;

  let rankings: ScopeRankingDto[] = [];
  let history: RankingPointDto[] = [];
  if (season) {
    const rows = await prisma.ranking.findMany({ where: { playerId: found.id, sportId: sport.id, seasonId: season.id } });
    // Only the scopes the player is in now; a hidden city is not revealed through its ranking.
    const current = rows.filter(
      (r) => r.scope === 'GLOBAL' || (r.scope === 'COUNTRY' && r.scopeRef === countryId) || (r.scope === 'CITY' && r.scopeRef === cityId && showCity),
    );
    const order = { GLOBAL: 0, COUNTRY: 1, CITY: 2 };
    rankings = current
      .sort((a, b) => order[a.scope] - order[b.scope])
      .map((r) => ({
        scope: r.scope,
        label: r.scope === 'GLOBAL' ? null : r.scope === 'CITY' ? (profile?.city?.name ?? null) : (profile?.city?.country.name ?? profile?.country?.name ?? null),
        position: r.position,
        previousPosition: r.previousPosition,
        points: Math.round(r.points),
        matches: r.matches,
        wins: r.wins,
        losses: r.losses,
        draws: r.draws,
        streak: r.streak,
        provisional: r.provisional,
      }));
    const rows2 = await prisma.rankingHistory.findMany({
      where: { playerId: found.id, sportId: sport.id, seasonId: season.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    history = rows2.map((h) => ({
      at: h.createdAt.toISOString(),
      points: Math.round(h.pointsAfter),
      position: h.positionAfter,
      kind: historyKind(h),
      reason: historyKind(h) === 'adjustment' ? h.reason : null,
    }));
  }

  const statRows = await prisma.playerStatistic.findMany({ where: { playerId: found.id, sportId: sport.id, seasonId: season?.id ?? null } });
  const stats = sport.statDefinitions
    .map((d) => ({ key: d.key, label: d.label, unit: d.unit, value: statRows.find((s) => s.key === d.key)?.value }))
    .filter((s): s is { key: string; label: string; unit: string | null; value: number } => typeof s.value === 'number');

  const teamIds = (await prisma.teamMember.findMany({ where: { playerId: found.id, team: { sportId: sport.id } }, select: { teamId: true } })).map((m) => m.teamId);
  const matches = await prisma.match.findMany({
    where: {
      sportId: sport.id,
      status: 'COMPLETED',
      results: { some: { status: 'APPROVED' } },
      participants: { some: { OR: [{ playerId: found.id }, ...(teamIds.length ? [{ teamId: { in: teamIds } }] : [])] } },
    },
    orderBy: { endedAt: 'desc' },
    take: 10,
    include: matchCardInclude,
  });

  return {
    sport: { slug: sport.slug, name: sport.name, icon: sport.icon, type: sport.type },
    season: season ? { slug: season.slug, name: season.name, status: season.status } : null,
    rankings,
    history,
    stats,
    recentResults: matches.map(toMatchCard),
  };
}

export async function follow(userId: string, handle: string) {
  const player = await findVisible(handle);
  if (player.userId === userId) throw badRequest('CANNOT_FOLLOW_SELF', 'You cannot follow yourself.');
  await prisma.follower.upsert({
    where: { userId_playerId: { userId, playerId: player.id } },
    update: {},
    create: { userId, playerId: player.id },
  });
  return { following: true, followers: await prisma.follower.count({ where: { playerId: player.id } }) };
}

export async function unfollow(userId: string, handle: string) {
  const player = await findVisible(handle);
  await prisma.follower.deleteMany({ where: { userId, playerId: player.id } });
  return { following: false, followers: await prisma.follower.count({ where: { playerId: player.id } }) };
}

// ── Own profile ──

async function ownPlayer(userId: string) {
  const player = await prisma.player.findUnique({ where: { userId }, select: { id: true } });
  if (!player) throw notFound('Player profile');
  return player;
}

export async function getOwnProfile(userId: string): Promise<OwnProfileDto> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      username: true,
      player: { select: { id: true, rivalaId: true, headline: true } },
      profile: { select: { fullName: true, bio: true, avatarUrl: true, coverUrl: true, dateOfBirth: true, cityId: true, privacy: true, city: { select: { name: true, slug: true } } } },
    },
  });
  const p = user.profile;
  return {
    rivalaId: user.player?.rivalaId ?? null,
    handle: user.username,
    fullName: p?.fullName ?? '',
    headline: user.player?.headline ?? null,
    bio: p?.bio ?? null,
    avatarUrl: p?.avatarUrl ?? null,
    coverUrl: p?.coverUrl ?? null,
    dateOfBirth: p?.dateOfBirth ? p.dateOfBirth.toISOString().slice(0, 10) : null,
    city: p?.city ? { id: p.cityId!, name: p.city.name, slug: p.city.slug } : null,
    privacy: readPrivacy(p?.privacy),
  };
}

export async function updateOwnProfile(actor: Actor, input: ProfileUpdate) {
  const before = await prisma.userProfile.findUnique({ where: { userId: actor.id } });
  if (!before) throw notFound('Profile');
  const data: Prisma.UserProfileUncheckedUpdateInput = {};
  if (input.fullName !== undefined) data.fullName = input.fullName;
  if (input.bio !== undefined) data.bio = input.bio || null;
  if (input.cityId !== undefined) {
    if (input.cityId === null) {
      data.cityId = null;
    } else {
      const city = await prisma.city.findFirst({ where: { id: input.cityId, enabled: true }, select: { id: true, countryId: true } });
      if (!city) throw badRequest('INVALID_CITY', 'Choose a city from the list.');
      data.cityId = city.id;
      data.countryId = city.countryId;
    }
  }
  if (input.dateOfBirth !== undefined) {
    if (input.dateOfBirth === null) {
      data.dateOfBirth = null;
    } else {
      const dob = new Date(`${input.dateOfBirth}T00:00:00Z`);
      const { minAge } = await getSetting('registration');
      const age = ageOn(dob);
      if (age < minAge || age > 110) throw badRequest('INVALID_DATE_OF_BIRTH', `You must be at least ${minAge} years old.`);
      data.dateOfBirth = dob;
    }
  }
  const privacyBefore = readPrivacy(before.privacy);
  const privacy = input.privacy ? { ...privacyBefore, ...input.privacy } : privacyBefore;
  if (input.privacy) data.privacy = privacy;

  const placeChanged = (data.cityId !== undefined && data.cityId !== before.cityId) || privacy.showCity !== privacyBefore.showCity;
  await prisma.$transaction(
    async (tx) => {
      await tx.userProfile.update({ where: { userId: actor.id }, data });
      if (input.headline !== undefined) await tx.player.update({ where: { userId: actor.id }, data: { headline: input.headline || null } });
      // City or its visibility decides which local rankings list the player.
      if (placeChanged) {
        const player = await tx.player.findUnique({ where: { userId: actor.id }, select: { id: true } });
        if (player) await syncSubjectScopes(tx, { kind: 'player', id: player.id });
      }
    },
    { timeout: 60_000 },
  );
  return getOwnProfile(actor.id);
}

// ── Own sports ──

const sportWithFields = { registrationFields: { orderBy: { sortOrder: 'asc' as const } } };

export async function listOwnSports(userId: string): Promise<OwnSportDto[]> {
  const player = await ownPlayer(userId);
  const rows = await prisma.playerSport.findMany({
    where: { playerId: player.id, sport: { deletedAt: null } },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    include: { sport: { include: sportWithFields } },
  });
  return rows.map((r) => {
    const schema = buildRegistrationDetailsSchema(r.sport.registrationFields);
    return {
      sport: { id: r.sport.id, slug: r.sport.slug, name: r.sport.name, icon: r.sport.icon, type: r.sport.type, enabled: r.sport.enabled },
      isPrimary: r.isPrimary,
      answers: r.details as Record<string, string | number>,
      details: labelledDetails(r.details, r.sport.registrationFields),
      /** False when the sport gained a required field since the player answered. */
      complete: schema.safeParse(r.details).success,
    };
  });
}

export async function saveOwnSport(userId: string, sportId: string, details: Record<string, unknown>) {
  const player = await ownPlayer(userId);
  const sport = await prisma.sport.findFirst({ where: { id: sportId, enabled: true, deletedAt: null }, include: sportWithFields });
  if (!sport) throw notFound('Sport');
  const parsed = buildRegistrationDetailsSchema(sport.registrationFields).safeParse(details);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? 'details')] ??= issue.message;
    throw badRequest('VALIDATION_ERROR', 'Some answers need attention.', fieldErrors);
  }
  const hasAny = await prisma.playerSport.count({ where: { playerId: player.id } });
  await prisma.playerSport.upsert({
    where: { playerId_sportId: { playerId: player.id, sportId } },
    update: { details: parsed.data as Prisma.InputJsonValue },
    create: { playerId: player.id, sportId, details: parsed.data as Prisma.InputJsonValue, isPrimary: hasAny === 0 },
  });
  return listOwnSports(userId);
}

export async function removeOwnSport(userId: string, sportId: string) {
  const player = await ownPlayer(userId);
  const row = await prisma.playerSport.findUnique({ where: { playerId_sportId: { playerId: player.id, sportId } } });
  if (!row) throw notFound('Sport');
  const inTeam = await prisma.teamMember.count({ where: { playerId: player.id, leftAt: null, team: { sportId, deletedAt: null } } });
  if (inTeam) throw conflict('IN_TEAM', 'Leave your team in this sport before removing it.');
  await prisma.$transaction(async (tx) => {
    await tx.playerSport.delete({ where: { id: row.id } });
    if (row.isPrimary) {
      const next = await tx.playerSport.findFirst({ where: { playerId: player.id }, orderBy: { createdAt: 'asc' } });
      if (next) await tx.playerSport.update({ where: { id: next.id }, data: { isPrimary: true } });
    }
  });
  return listOwnSports(userId);
}

export async function setPrimarySport(userId: string, sportId: string) {
  const player = await ownPlayer(userId);
  const row = await prisma.playerSport.findUnique({ where: { playerId_sportId: { playerId: player.id, sportId } } });
  if (!row) throw notFound('Sport');
  await prisma.$transaction([
    prisma.playerSport.updateMany({ where: { playerId: player.id }, data: { isPrimary: false } }),
    prisma.playerSport.update({ where: { id: row.id }, data: { isPrimary: true } }),
  ]);
  return listOwnSports(userId);
}

// ── Admin ──

export async function adminListPlayers(q: { q?: string; page: number; pageSize: number }) {
  const where: Prisma.PlayerWhereInput = q.q
    ? {
        OR: [
          { rivalaId: q.q.toUpperCase() },
          { user: { username: { contains: q.q.toLowerCase() } } },
          { user: { email: { contains: q.q.toLowerCase() } } },
          { user: { profile: { fullName: { contains: q.q, mode: 'insensitive' } } } },
        ],
      }
    : {};
  const [total, rows] = await Promise.all([
    prisma.player.count({ where }),
    prisma.player.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(q),
      select: {
        id: true,
        rivalaId: true,
        isDemo: true,
        createdAt: true,
        user: { select: { id: true, username: true, email: true, status: true, profile: { select: { fullName: true, avatarUrl: true, city: { select: { name: true } } } } } },
        _count: { select: { sports: true, teamMemberships: { where: { leftAt: null } } } },
      },
    }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      rivalaId: r.rivalaId,
      userId: r.user?.id ?? null,
      username: r.user?.username ?? null,
      email: r.user?.email ?? null,
      status: r.user?.status ?? null,
      fullName: r.user?.profile?.fullName ?? r.rivalaId,
      avatarUrl: r.user?.profile?.avatarUrl ?? null,
      city: r.user?.profile?.city?.name ?? null,
      sports: r._count.sports,
      teams: r._count.teamMemberships,
      isDemo: r.isDemo,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
  };
}

export async function adminGetPlayer(id: string) {
  const player = await prisma.player.findUnique({ where: { id }, include: { ...publicPlayerInclude, user: { select: { ...publicPlayerInclude.user.select, id: true, email: true, phone: true } } } });
  if (!player) throw notFound('Player');
  const pub = toPublicPlayer(player, { isSelf: false, following: false });
  const profile = player.user?.profile;
  return {
    ...pub,
    // Admins with players.write see the full record.
    city: profile?.city?.name ?? null,
    followers: player._count.followers,
    private: {
      userId: player.user?.id ?? null,
      email: player.user?.email ?? null,
      phone: player.user?.phone ?? null,
      status: player.user?.status ?? null,
      dateOfBirth: profile?.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      privacy: readPrivacy(profile?.privacy),
    },
  };
}

export async function adminUpdatePlayer(actor: Actor, id: string, input: { fullName?: string; headline?: string | null; bio?: string | null }) {
  const player = await prisma.player.findUnique({ where: { id }, include: { user: { select: { id: true, profile: true } } } });
  if (!player) throw notFound('Player');
  await prisma.$transaction(async (tx) => {
    if (input.headline !== undefined) await tx.player.update({ where: { id }, data: { headline: input.headline || null } });
    if (player.user?.profile && (input.fullName !== undefined || input.bio !== undefined)) {
      await tx.userProfile.update({
        where: { userId: player.user.id },
        data: { ...(input.fullName !== undefined ? { fullName: input.fullName } : {}), ...(input.bio !== undefined ? { bio: input.bio || null } : {}) },
      });
    }
    await writeAudit(tx, {
      actorId: actor.id,
      ip: actor.ip,
      action: 'player.update',
      entity: 'Player',
      entityId: id,
      before: { fullName: player.user?.profile?.fullName, headline: player.headline, bio: player.user?.profile?.bio },
      after: input,
    });
  });
  return adminGetPlayer(id);
}
