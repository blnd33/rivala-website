import type { MyTeamsDto, TeamCardDto, TeamDto, TeamInvitationDto, TeamMemberDto, TeamRoleKey, ScopeRankingDto } from '@rivala/shared';
import { prisma, type Prisma, type Tx } from '../../db';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';
import { skipTake } from '../../lib/http';
import { getSetting } from '../settings/service';
import { announce, notify, type NewNotification } from '../notifications/service';
import { matchCardInclude, toMatchCard } from '../home/cards';
import { playerSummarySelect, toPlayerSummary } from '../players/serialize';
import { visiblePlayer } from '../players/service';
import { syncSubjectScopes } from '../rankings/engine';
import { refreshAllPositions } from '../rankings/positions';
import { readRule } from '../rankings/methods';

/**
 * Teams for TEAM sports. Who may manage a team is decided by membership in *that* team
 * (captain, vice-captain) or the `teams.write` permission, never by the global
 * `team_captain` role, which only mirrors who captains something.
 */

export interface Viewer {
  id: string;
  permissions: Set<string>;
  ip?: string;
}

const MANAGERS: TeamRoleKey[] = ['CAPTAIN', 'VICE_CAPTAIN'];
const DAY = 24 * 60 * 60 * 1000;

// ── Helpers ──

async function playerOf(tx: Tx | typeof prisma, userId: string) {
  const p = await tx.player.findUnique({ where: { userId }, select: { id: true } });
  if (!p) throw notFound('Player profile');
  return p.id;
}

/** Serializes membership changes for one player, so two accepts cannot both succeed. */
async function lockPlayer(tx: Tx, playerId: string) {
  await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext($1))`, `player:${playerId}`);
}

async function loadTeam(tx: Tx | typeof prisma, teamId: string) {
  const team = await tx.team.findUnique({ where: { id: teamId }, include: { sport: { select: { id: true, name: true, slug: true, type: true, teamSize: true } } } });
  if (!team) throw notFound('Team');
  return team;
}

/** The viewer's active role in the team and whether they may manage it. */
async function access(tx: Tx | typeof prisma, viewer: Viewer, teamId: string) {
  const team = await loadTeam(tx, teamId);
  const player = await tx.player.findUnique({ where: { userId: viewer.id }, select: { id: true } });
  const membership = player
    ? await tx.teamMember.findFirst({ where: { teamId, playerId: player.id, leftAt: null }, select: { id: true, role: true } })
    : null;
  const admin = viewer.permissions.has('teams.write');
  return { team, playerId: player?.id ?? null, membership, admin };
}

function requireRole(a: Awaited<ReturnType<typeof access>>, roles: TeamRoleKey[]) {
  if (a.admin) return;
  if (!a.membership || !roles.includes(a.membership.role)) {
    throw forbiddenTeam(roles.length === 1 ? 'Only the captain can do that.' : 'Only the captain or vice-captain can do that.');
  }
}

const forbiddenTeam = (message: string) => new AppError(403, 'NOT_CAPTAIN', message);

function requireOpen(team: { deletedAt: Date | null }) {
  if (team.deletedAt) throw conflict('TEAM_ARCHIVED', 'This team is archived.');
}

async function rosterLimit(teamSize: number) {
  const { rosterFactor } = await getSetting('teams');
  return Math.max(teamSize, Math.floor(teamSize * rosterFactor));
}

/** Grants `team_captain` to a user who captains at least one active team, and removes it otherwise. */
export async function syncCaptainRole(tx: Tx, playerId: string) {
  const player = await tx.player.findUnique({ where: { id: playerId }, select: { userId: true } });
  if (!player?.userId) return;
  const captains = await tx.teamMember.count({ where: { playerId, role: 'CAPTAIN', leftAt: null, team: { deletedAt: null } } });
  const role = await tx.role.findUnique({ where: { key: 'team_captain' }, select: { id: true } });
  if (!role) return;
  if (captains > 0) {
    await tx.userRole.upsert({ where: { userId_roleId: { userId: player.userId, roleId: role.id } }, update: {}, create: { userId: player.userId, roleId: role.id } });
  } else {
    await tx.userRole.deleteMany({ where: { userId: player.userId, roleId: role.id } });
  }
}

function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

async function uniqueSlug(tx: Tx, name: string) {
  const base = slugify(name) || 'team';
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 && base !== 'team' ? base : `${base}-${Math.random().toString(36).slice(2, 7)}`;
    if (!(await tx.team.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  throw conflict('SLUG_TAKEN', 'Choose another team name.');
}

/** Notifications collected inside a transaction and announced once it commits. */
class Outbox {
  private users = new Set<string>();
  constructor(private tx: Tx) {}
  async send(playerOrUserIds: { userId?: string | null }[], n: NewNotification) {
    for (const r of playerOrUserIds) {
      if (!r.userId) continue;
      await notify(this.tx, r.userId, n);
      this.users.add(r.userId);
    }
  }
  flush() {
    return Promise.all([...this.users].map((id) => announce(id)));
  }
}

async function managersOf(tx: Tx, teamId: string) {
  const rows = await tx.teamMember.findMany({ where: { teamId, leftAt: null, role: { in: MANAGERS } }, select: { player: { select: { userId: true } } } });
  return rows.map((r) => r.player);
}

async function userOfPlayer(tx: Tx, playerId: string) {
  return tx.player.findUniqueOrThrow({ where: { id: playerId }, select: { userId: true } });
}

/**
 * Adds a player to a team, ending their membership of another team in the same sport (a
 * transfer). Runs under the player's lock so concurrent accepts are applied one at a time.
 */
export async function joinTeam(tx: Tx, input: { teamId: string; playerId: string; role?: TeamRoleKey; skipCooldown?: boolean }) {
  await lockPlayer(tx, input.playerId);
  const team = await loadTeam(tx, input.teamId);
  requireOpen(team);
  const registered = await tx.playerSport.count({ where: { playerId: input.playerId, sportId: team.sportId } });
  if (!registered) throw conflict('SPORT_NOT_REGISTERED', `The player has not registered for ${team.sport.name}.`);

  const current = await tx.teamMember.findFirst({
    where: { playerId: input.playerId, leftAt: null, team: { sportId: team.sportId, deletedAt: null } },
    select: { id: true, teamId: true, role: true, joinedAt: true },
  });
  if (current?.teamId === team.id) throw conflict('ALREADY_IN_TEAM', 'The player is already in this team.');

  const active = await tx.teamMember.count({ where: { teamId: team.id, leftAt: null } });
  if (active >= (await rosterLimit(team.sport.teamSize))) throw conflict('ROSTER_FULL', 'This team has no free places.');

  if (current) {
    if (current.role === 'CAPTAIN') throw conflict('CAPTAIN_MUST_HAND_OVER', 'Hand over the captaincy of your current team before moving.');
    const { transferCooldownDays } = await getSetting('teams');
    if (!input.skipCooldown && current.joinedAt.getTime() > Date.now() - transferCooldownDays * DAY) {
      const until = new Date(current.joinedAt.getTime() + transferCooldownDays * DAY);
      throw conflict('TRANSFER_COOLDOWN', `You can change team in this sport again on ${until.toISOString().slice(0, 10)}.`);
    }
    await tx.teamMember.update({ where: { id: current.id }, data: { leftAt: new Date() } });
  }
  const member = await tx.teamMember.create({ data: { teamId: team.id, playerId: input.playerId, role: input.role ?? 'MEMBER' } });
  // Other open offers in this sport are settled by the move.
  await tx.teamInvitation.updateMany({
    where: { playerId: input.playerId, status: 'PENDING', team: { sportId: team.sportId }, NOT: { teamId: team.id } },
    data: { status: 'CANCELLED' },
  });
  await syncCaptainRole(tx, input.playerId);
  return { member, team, transferredFrom: current?.teamId ?? null };
}

// ── Reading ──

const memberInclude = { player: { select: playerSummarySelect } } satisfies Prisma.TeamMemberInclude;

function toMember(m: Prisma.TeamMemberGetPayload<{ include: typeof memberInclude }>): TeamMemberDto {
  return {
    id: m.id,
    player: toPlayerSummary(m.player),
    role: m.role,
    number: m.number,
    position: m.position,
    joinedAt: m.joinedAt.toISOString(),
    leftAt: m.leftAt?.toISOString() ?? null,
  };
}

const ROLE_ORDER: Record<TeamRoleKey, number> = { CAPTAIN: 0, VICE_CAPTAIN: 1, MEMBER: 2 };
export const sortRoster = <T extends { role: TeamRoleKey; number: number | null; player: { fullName: string } }>(rows: T[]) =>
  [...rows].sort(
    (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || (a.number ?? 1000) - (b.number ?? 1000) || a.player.fullName.localeCompare(b.player.fullName),
  );

export async function listTeams(q: { sport?: string; city?: string; q?: string; page: number; pageSize: number }) {
  const where: Prisma.TeamWhereInput = {
    deletedAt: null,
    sport: { enabled: true, deletedAt: null, ...(q.sport ? { slug: q.sport } : {}) },
    ...(q.city ? { city: { slug: q.city } } : {}),
    ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
  };
  const season = await prisma.season.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
  const [total, rows] = await Promise.all([
    prisma.team.count({ where }),
    prisma.team.findMany({
      where,
      orderBy: { name: 'asc' },
      ...skipTake(q),
      include: {
        sport: { select: { slug: true, name: true, icon: true } },
        city: { select: { name: true } },
        _count: { select: { members: { where: { leftAt: null } } } },
        rankings: season ? { where: { seasonId: season.id, scope: 'GLOBAL' }, take: 1 } : false,
      },
    }),
  ]);
  const items: TeamCardDto[] = rows.map((t) => {
    const r = t.rankings?.[0];
    return {
      id: t.id,
      slug: t.slug,
      name: t.name,
      logoUrl: t.logoUrl,
      city: t.city?.name ?? null,
      sport: t.sport,
      members: t._count.members,
      ranking: r ? { position: r.position, points: Math.round(r.points), provisional: r.provisional } : null,
    };
  });
  return { items, total };
}

export async function getTeam(slug: string, viewer: Viewer | null): Promise<TeamDto> {
  const team = await prisma.team.findUnique({
    where: { slug },
    include: {
      sport: { select: { slug: true, name: true, icon: true, teamSize: true } },
      city: { select: { id: true, name: true, countryId: true, country: { select: { name: true } } } },
      members: { include: memberInclude, orderBy: { joinedAt: 'asc' } },
    },
  });
  if (!team) throw notFound('Team');
  const season = await prisma.season.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
  const rows = season ? await prisma.ranking.findMany({ where: { teamId: team.id, seasonId: season.id } }) : [];
  const countryId = team.city?.countryId ?? team.countryId;
  const rankings: ScopeRankingDto[] = rows
    .filter((r) => r.scope === 'GLOBAL' || (r.scope === 'CITY' && r.scopeRef === team.cityId) || (r.scope === 'COUNTRY' && r.scopeRef === countryId))
    .sort((a, b) => ['GLOBAL', 'COUNTRY', 'CITY'].indexOf(a.scope) - ['GLOBAL', 'COUNTRY', 'CITY'].indexOf(b.scope))
    .map((r) => ({
      scope: r.scope,
      label: r.scope === 'GLOBAL' ? null : r.scope === 'CITY' ? (team.city?.name ?? null) : (team.city?.country.name ?? null),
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
  const matches = await prisma.match.findMany({
    where: { status: 'COMPLETED', results: { some: { status: 'APPROVED' } }, participants: { some: { teamId: team.id } } },
    orderBy: { endedAt: 'desc' },
    take: 10,
    include: matchCardInclude,
  });

  let viewerInfo: TeamDto['viewer'] = { role: null, canManage: false, isCaptain: false, pending: null, canRequest: false };
  if (viewer) {
    const player = await prisma.player.findUnique({ where: { userId: viewer.id }, select: { id: true } });
    const mine = player ? team.members.find((m) => m.playerId === player.id && !m.leftAt) : undefined;
    const pending = player
      ? await prisma.teamInvitation.findFirst({ where: { teamId: team.id, playerId: player.id, status: 'PENDING', expiresAt: { gt: new Date() } }, select: { id: true, kind: true } })
      : null;
    const registered = player ? await prisma.playerSport.count({ where: { playerId: player.id, sportId: team.sportId } }) : 0;
    viewerInfo = {
      role: mine?.role ?? null,
      canManage: !team.deletedAt && (viewer.permissions.has('teams.write') || (mine ? MANAGERS.includes(mine.role) : false)),
      isCaptain: mine?.role === 'CAPTAIN',
      pending,
      canRequest: Boolean(player && !team.deletedAt && !mine && !pending && registered),
    };
  }
  const active = team.members.filter((m) => !m.leftAt).map(toMember);
  const r = rows.find((x) => x.scope === 'GLOBAL');
  return {
    id: team.id,
    slug: team.slug,
    name: team.name,
    logoUrl: team.logoUrl,
    coverUrl: team.coverUrl,
    description: team.description,
    city: team.city?.name ?? null,
    cityId: team.cityId,
    sport: { slug: team.sport.slug, name: team.sport.name, icon: team.sport.icon },
    sportId: team.sportId,
    archived: Boolean(team.deletedAt),
    createdAt: team.createdAt.toISOString(),
    rosterLimit: await rosterLimit(team.sport.teamSize),
    roster: sortRoster(active),
    former: team.members.filter((m) => m.leftAt).map(toMember).sort((a, b) => b.leftAt!.localeCompare(a.leftAt!)),
    ranking: r ? { position: r.position, points: Math.round(r.points), provisional: r.provisional } : null,
    rankings,
    recentResults: matches.map(toMatchCard),
    viewer: viewerInfo,
  };
}

// ── Creating and editing ──

export async function createTeam(viewer: Viewer, input: { name: string; sportId: string; cityId?: string | null; description?: string | null }) {
  const out = await prisma.$transaction(async (tx) => {
    const playerId = await playerOf(tx, viewer.id);
    const sport = await tx.sport.findFirst({ where: { id: input.sportId, enabled: true, deletedAt: null } });
    if (!sport) throw notFound('Sport');
    if (sport.type !== 'TEAM') throw badRequest('TEAM_SPORT_ONLY', `${sport.name} is ranked per player; it has no teams.`);
    await lockPlayer(tx, playerId);
    if (!(await tx.playerSport.count({ where: { playerId, sportId: sport.id } }))) {
      throw conflict('SPORT_NOT_REGISTERED', `Add ${sport.name} to your sports before creating a team.`);
    }
    const inTeam = await tx.teamMember.count({ where: { playerId, leftAt: null, team: { sportId: sport.id, deletedAt: null } } });
    if (inTeam) throw conflict('ALREADY_IN_TEAM', `Leave your ${sport.name} team before creating another.`);
    const city = input.cityId ? await tx.city.findFirst({ where: { id: input.cityId, enabled: true } }) : null;
    if (input.cityId && !city) throw badRequest('INVALID_CITY', 'Choose a city from the list.');
    const team = await tx.team.create({
      data: {
        name: input.name,
        slug: await uniqueSlug(tx, input.name),
        sportId: sport.id,
        cityId: city?.id ?? null,
        countryId: city?.countryId ?? null,
        description: input.description || null,
        members: { create: { playerId, role: 'CAPTAIN' } },
      },
    });
    await syncCaptainRole(tx, playerId);
    await writeAudit(tx, { actorId: viewer.id, ip: viewer.ip, action: 'team.create', entity: 'Team', entityId: team.id, after: team });
    return team;
  });
  return out;
}

export async function updateTeam(viewer: Viewer, teamId: string, input: { name?: string; cityId?: string | null; description?: string | null }) {
  return prisma.$transaction(
    async (tx) => {
      const a = await access(tx, viewer, teamId);
      requireRole(a, MANAGERS);
      requireOpen(a.team);
      const data: Prisma.TeamUncheckedUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.description !== undefined) data.description = input.description || null;
      if (input.cityId !== undefined) {
        const city = input.cityId ? await tx.city.findFirst({ where: { id: input.cityId, enabled: true } }) : null;
        if (input.cityId && !city) throw badRequest('INVALID_CITY', 'Choose a city from the list.');
        data.cityId = city?.id ?? null;
        data.countryId = city?.countryId ?? null;
      }
      const after = await tx.team.update({ where: { id: teamId }, data });
      if (input.cityId !== undefined && input.cityId !== a.team.cityId) await syncSubjectScopes(tx, { kind: 'team', id: teamId });
      await writeAudit(tx, { actorId: viewer.id, ip: viewer.ip, action: 'team.update', entity: 'Team', entityId: teamId, before: a.team, after });
      return after;
    },
    { timeout: 60_000 },
  );
}

/** Ends every membership and open offer; history and rankings stay, without positions. */
async function archive(tx: Tx, teamId: string, actor: Viewer) {
  const now = new Date();
  const members = await tx.teamMember.findMany({ where: { teamId, leftAt: null }, select: { playerId: true } });
  await tx.team.update({ where: { id: teamId }, data: { deletedAt: now } });
  await tx.teamMember.updateMany({ where: { teamId, leftAt: null }, data: { leftAt: now } });
  await tx.teamInvitation.updateMany({ where: { teamId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  for (const m of members) await syncCaptainRole(tx, m.playerId);
  const team = await tx.team.findUniqueOrThrow({ where: { id: teamId }, select: { sportId: true } });
  const season = await tx.season.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
  const rule = await tx.rankingRule.findFirst({ where: { sportId: team.sportId, active: true } });
  if (season && rule) await refreshAllPositions(tx, team.sportId, season.id, readRule(rule.method, rule.parameters).method);
  await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'team.archive', entity: 'Team', entityId: teamId, after: { deletedAt: now } });
}

export async function archiveTeam(viewer: Viewer, teamId: string) {
  await prisma.$transaction(async (tx) => {
    const a = await access(tx, viewer, teamId);
    requireRole(a, ['CAPTAIN']);
    requireOpen(a.team);
    await archive(tx, teamId, viewer);
  });
  return { id: teamId, archived: true };
}

// ── Invitations and requests ──

async function expiry() {
  const { invitationDays } = await getSetting('teams');
  return new Date(Date.now() + invitationDays * DAY);
}

const isUniqueViolation = (e: unknown) => Boolean(e && typeof e === 'object' && 'code' in e && e.code === 'P2002');

export async function invite(viewer: Viewer, teamId: string, input: { rivalaId: string; message?: string }) {
  const outbox: Outbox[] = [];
  const result = await prisma
    .$transaction(async (tx) => {
      const a = await access(tx, viewer, teamId);
      requireRole(a, MANAGERS);
      requireOpen(a.team);
      const target = await tx.player.findFirst({ where: { AND: [{ rivalaId: input.rivalaId.toUpperCase() }, visiblePlayer] }, select: { id: true, userId: true } });
      if (!target) throw notFound('Player');
      if (!(await tx.playerSport.count({ where: { playerId: target.id, sportId: a.team.sportId } }))) {
        throw conflict('SPORT_NOT_REGISTERED', `This player has not registered for ${a.team.sport.name}.`);
      }
      if (await tx.teamMember.count({ where: { teamId, playerId: target.id, leftAt: null } })) throw conflict('ALREADY_IN_TEAM', 'This player is already in the team.');
      await tx.teamInvitation.updateMany({ where: { teamId, playerId: target.id, status: 'PENDING', expiresAt: { lte: new Date() } }, data: { status: 'CANCELLED' } });
      const inv = await tx.teamInvitation.create({
        data: { teamId, playerId: target.id, kind: 'INVITE', message: input.message || null, expiresAt: await expiry(), createdById: viewer.id },
      });
      const box = new Outbox(tx);
      await box.send([target], {
        type: 'team.invited',
        title: `Invitation from ${a.team.name}`,
        body: `${a.team.name} invited you to join their ${a.team.sport.name} team.`,
        link: '/account/teams',
        data: { team: a.team.name, sport: a.team.sport.name },
      });
      outbox.push(box);
      return inv;
    })
    .catch((e: unknown) => {
      if (isUniqueViolation(e)) throw conflict('INVITATION_STATE', 'There is already an open invitation or request between this player and the team.');
      throw e;
    });
  await Promise.all(outbox.map((b) => b.flush()));
  return result;
}

export async function requestToJoin(viewer: Viewer, teamId: string, input: { message?: string }) {
  const outbox: Outbox[] = [];
  const result = await prisma
    .$transaction(async (tx) => {
      const team = await loadTeam(tx, teamId);
      requireOpen(team);
      const playerId = await playerOf(tx, viewer.id);
      if (!(await tx.playerSport.count({ where: { playerId, sportId: team.sportId } }))) {
        throw conflict('SPORT_NOT_REGISTERED', `Add ${team.sport.name} to your sports first.`);
      }
      if (await tx.teamMember.count({ where: { teamId, playerId, leftAt: null } })) throw conflict('ALREADY_IN_TEAM', 'You are already in this team.');
      await tx.teamInvitation.updateMany({ where: { teamId, playerId, status: 'PENDING', expiresAt: { lte: new Date() } }, data: { status: 'CANCELLED' } });
      const req = await tx.teamInvitation.create({
        data: { teamId, playerId, kind: 'REQUEST', message: input.message || null, expiresAt: await expiry(), createdById: viewer.id },
      });
      const name = (await tx.userProfile.findUnique({ where: { userId: viewer.id }, select: { fullName: true } }))?.fullName ?? 'A player';
      const box = new Outbox(tx);
      await box.send(await managersOf(tx, teamId), {
        type: 'team.requested',
        title: `${name} wants to join ${team.name}`,
        body: `${name} asked to join ${team.name}.`,
        link: `/teams/${team.slug}/manage`,
        data: { team: team.name, player: name },
      });
      outbox.push(box);
      return req;
    })
    .catch((e: unknown) => {
      if (isUniqueViolation(e)) throw conflict('INVITATION_STATE', 'You already have an open request or invitation for this team.');
      throw e;
    });
  await Promise.all(outbox.map((b) => b.flush()));
  return result;
}

async function loadInvitation(tx: Tx, id: string) {
  const inv = await tx.teamInvitation.findUnique({ where: { id }, include: { team: { include: { sport: { select: { name: true } } } } } });
  if (!inv) throw notFound('Invitation');
  if (inv.status !== 'PENDING' || inv.expiresAt <= new Date()) throw conflict('INVITATION_STATE', 'This invitation is no longer open.');
  return inv;
}

/**
 * Accept or reject. An invitation is answered by the invited player; a join request by the
 * team's captain or vice-captain (or `teams.write`).
 */
export async function respond(viewer: Viewer, invitationId: string, answer: 'accept' | 'reject') {
  const outbox: Outbox[] = [];
  const result = await prisma.$transaction(async (tx) => {
    const inv = await loadInvitation(tx, invitationId);
    // Take the player's lock before touching any invitation row, the same order joinTeam uses.
    await lockPlayer(tx, inv.playerId);
    if (inv.kind === 'INVITE') {
      const playerId = await playerOf(tx, viewer.id);
      if (playerId !== inv.playerId) throw forbidden('This invitation is for someone else.');
    } else {
      requireRole(await access(tx, viewer, inv.teamId), MANAGERS);
    }
    const moved = await tx.teamInvitation.updateMany({ where: { id: inv.id, status: 'PENDING' }, data: { status: answer === 'accept' ? 'ACCEPTED' : 'REJECTED' } });
    if (moved.count !== 1) throw conflict('INVITATION_STATE', 'This invitation is no longer open.');
    if (answer === 'accept') await joinTeam(tx, { teamId: inv.teamId, playerId: inv.playerId });

    const box = new Outbox(tx);
    const playerUser = await userOfPlayer(tx, inv.playerId);
    const playerName = (await tx.player.findUnique({ where: { id: inv.playerId }, select: { user: { select: { profile: { select: { fullName: true } } } } } }))?.user?.profile?.fullName ?? 'The player';
    const tell = inv.kind === 'INVITE' ? await managersOf(tx, inv.teamId) : [playerUser];
    const accepted = answer === 'accept';
    await box.send(tell, {
      type: accepted ? 'team.accepted' : 'team.rejected',
      title: inv.kind === 'INVITE' ? `${playerName} ${accepted ? 'joined' : 'declined'} ${inv.team.name}` : `Your request to join ${inv.team.name} was ${accepted ? 'accepted' : 'declined'}`,
      body: inv.kind === 'INVITE' ? `${playerName} ${accepted ? 'accepted' : 'declined'} the invitation.` : `${inv.team.name} ${accepted ? 'accepted' : 'declined'} your request.`,
      link: `/teams/${inv.team.slug}`,
      data: { team: inv.team.name, player: playerName, kind: inv.kind },
    });
    outbox.push(box);
    await writeAudit(tx, { actorId: viewer.id, ip: viewer.ip, action: `team.invitation.${answer}`, entity: 'TeamInvitation', entityId: inv.id, before: { status: 'PENDING' }, after: { status: accepted ? 'ACCEPTED' : 'REJECTED' } });
    return { id: inv.id, status: accepted ? 'ACCEPTED' : 'REJECTED' };
  });
  await Promise.all(outbox.map((b) => b.flush()));
  return result;
}

/** The sender withdraws: a captain or vice-captain for invitations, the player for requests. */
export async function cancel(viewer: Viewer, invitationId: string) {
  return prisma.$transaction(async (tx) => {
    const inv = await loadInvitation(tx, invitationId);
    if (inv.kind === 'REQUEST') {
      if ((await playerOf(tx, viewer.id)) !== inv.playerId) throw forbidden('Only the player who asked can withdraw this request.');
    } else {
      requireRole(await access(tx, viewer, inv.teamId), MANAGERS);
    }
    await tx.teamInvitation.update({ where: { id: inv.id }, data: { status: 'CANCELLED' } });
    return { id: inv.id, status: 'CANCELLED' };
  });
}

const invitationInclude = {
  team: { select: { id: true, slug: true, name: true, logoUrl: true, sport: { select: { slug: true, name: true } } } },
  player: { select: playerSummarySelect },
} satisfies Prisma.TeamInvitationInclude;

function toInvitation(i: Prisma.TeamInvitationGetPayload<{ include: typeof invitationInclude }>): TeamInvitationDto {
  return {
    id: i.id,
    kind: i.kind,
    status: i.status,
    message: i.message,
    createdAt: i.createdAt.toISOString(),
    expiresAt: i.expiresAt.toISOString(),
    team: i.team,
    player: toPlayerSummary(i.player),
  };
}

/** Everything open that concerns the viewer: invitations to them, their requests, and requests to teams they manage. */
export async function myTeams(viewer: Viewer): Promise<MyTeamsDto> {
  const playerId = await playerOf(prisma, viewer.id);
  const open = { status: 'PENDING' as const, expiresAt: { gt: new Date() } };
  const memberships = await prisma.teamMember.findMany({
    where: { playerId, leftAt: null, team: { deletedAt: null } },
    include: { team: { select: { id: true, slug: true, name: true, logoUrl: true, sport: { select: { slug: true, name: true, icon: true } } } } },
  });
  const managed = memberships.filter((m) => MANAGERS.includes(m.role)).map((m) => m.teamId);
  const [received, sent, toManage] = await Promise.all([
    prisma.teamInvitation.findMany({ where: { playerId, kind: 'INVITE', ...open }, include: invitationInclude, orderBy: { createdAt: 'desc' } }),
    prisma.teamInvitation.findMany({ where: { playerId, kind: 'REQUEST', ...open }, include: invitationInclude, orderBy: { createdAt: 'desc' } }),
    managed.length
      ? prisma.teamInvitation.findMany({ where: { teamId: { in: managed }, ...open }, include: invitationInclude, orderBy: { createdAt: 'desc' } })
      : Promise.resolve([]),
  ]);
  return {
    memberships: memberships.map((m) => ({ id: m.id, role: m.role, number: m.number, position: m.position, joinedAt: m.joinedAt.toISOString(), team: m.team })),
    invitations: received.map(toInvitation),
    requests: sent.map(toInvitation),
    teamInbox: toManage.map(toInvitation),
  };
}

// ── Roster ──

export async function updateMember(viewer: Viewer, teamId: string, memberId: string, input: { role?: 'VICE_CAPTAIN' | 'MEMBER'; position?: string | null; number?: number | null }) {
  return prisma.$transaction(async (tx) => {
    const a = await access(tx, viewer, teamId);
    requireOpen(a.team);
    const member = await tx.teamMember.findFirst({ where: { id: memberId, teamId, leftAt: null } });
    if (!member) throw notFound('Team member');
    const self = a.membership?.id === memberId;
    // Members may set their own number and position; managers set anyone's; roles are the captain's call.
    if (input.role !== undefined) {
      requireRole(a, ['CAPTAIN']);
      if (member.role === 'CAPTAIN') throw conflict('CAPTAIN_MUST_HAND_OVER', 'Hand over the captaincy to change the captain’s role.');
    } else if (!self) {
      requireRole(a, MANAGERS);
    }
    if (input.number !== undefined && input.number !== null) {
      const taken = await tx.teamMember.count({ where: { teamId, leftAt: null, number: input.number, NOT: { id: memberId } } });
      if (taken) throw conflict('NUMBER_TAKEN', `Number ${input.number} is already taken in this team.`);
    }
    const after = await tx.teamMember.update({ where: { id: memberId }, data: input });
    await writeAudit(tx, { actorId: viewer.id, ip: viewer.ip, action: 'team.member.update', entity: 'TeamMember', entityId: memberId, before: member, after });
    return after;
  });
}

export async function removeMember(viewer: Viewer, teamId: string, memberId: string) {
  const outbox: Outbox[] = [];
  const result = await prisma.$transaction(async (tx) => {
    const a = await access(tx, viewer, teamId);
    requireRole(a, MANAGERS);
    requireOpen(a.team);
    const member = await tx.teamMember.findFirst({ where: { id: memberId, teamId, leftAt: null } });
    if (!member) throw notFound('Team member');
    if (member.role === 'CAPTAIN') throw conflict('CAPTAIN_MUST_HAND_OVER', 'The captain cannot be removed. Hand over the captaincy first.');
    if (member.role === 'VICE_CAPTAIN' && !a.admin && a.membership?.role !== 'CAPTAIN') throw forbiddenTeam('Only the captain can remove a vice-captain.');
    if (a.membership?.id === memberId) throw badRequest('USE_LEAVE', 'Use “Leave team” to leave.');
    await tx.teamMember.update({ where: { id: memberId }, data: { leftAt: new Date() } });
    const box = new Outbox(tx);
    await box.send([await userOfPlayer(tx, member.playerId)], {
      type: 'team.removed',
      title: `You left ${a.team.name}`,
      body: `You were removed from ${a.team.name}.`,
      link: `/teams/${a.team.slug}`,
      data: { team: a.team.name },
    });
    outbox.push(box);
    await writeAudit(tx, { actorId: viewer.id, ip: viewer.ip, action: 'team.member.remove', entity: 'TeamMember', entityId: memberId, before: member });
    return { id: memberId, removed: true };
  });
  await Promise.all(outbox.map((b) => b.flush()));
  return result;
}

/** Leaving. The captain must hand over first, unless they are the last member: then the team is archived. */
export async function leave(viewer: Viewer, teamId: string) {
  return prisma.$transaction(async (tx) => {
    const a = await access(tx, viewer, teamId);
    if (!a.membership) throw notFound('Team membership');
    if (a.membership.role === 'CAPTAIN') {
      const others = await tx.teamMember.count({ where: { teamId, leftAt: null, NOT: { id: a.membership.id } } });
      if (others) throw conflict('CAPTAIN_MUST_HAND_OVER', 'Hand over the captaincy before leaving the team.');
      await archive(tx, teamId, viewer);
      return { left: true, archived: true };
    }
    await tx.teamMember.update({ where: { id: a.membership.id }, data: { leftAt: new Date() } });
    return { left: true, archived: false };
  });
}

export async function handOver(viewer: Viewer, teamId: string, memberId: string) {
  const outbox: Outbox[] = [];
  const result = await prisma.$transaction(async (tx) => {
    const a = await access(tx, viewer, teamId);
    requireRole(a, ['CAPTAIN']);
    requireOpen(a.team);
    const target = await tx.teamMember.findFirst({ where: { id: memberId, teamId, leftAt: null } });
    if (!target) throw notFound('Team member');
    const captain = await tx.teamMember.findFirst({ where: { teamId, leftAt: null, role: 'CAPTAIN' } });
    if (!captain || captain.id === target.id) throw badRequest('ALREADY_CAPTAIN', 'This member is already the captain.');
    // Roles swap: the old captain takes the new captain's previous role.
    await tx.teamMember.update({ where: { id: captain.id }, data: { role: target.role } });
    await tx.teamMember.update({ where: { id: target.id }, data: { role: 'CAPTAIN' } });
    await syncCaptainRole(tx, captain.playerId);
    await syncCaptainRole(tx, target.playerId);
    const box = new Outbox(tx);
    await box.send([await userOfPlayer(tx, target.playerId)], {
      type: 'team.captaincy',
      title: `You are now captain of ${a.team.name}`,
      body: `The captaincy of ${a.team.name} was handed over to you.`,
      link: `/teams/${a.team.slug}/manage`,
      data: { team: a.team.name },
    });
    outbox.push(box);
    await writeAudit(tx, { actorId: viewer.id, ip: viewer.ip, action: 'team.captaincy', entity: 'Team', entityId: teamId, before: { captain: captain.playerId }, after: { captain: target.playerId } });
    return { captainMemberId: target.id };
  });
  await Promise.all(outbox.map((b) => b.flush()));
  return result;
}

/** For image routes: throws unless the viewer may manage the team. */
export async function assertManager(viewer: Viewer, teamId: string) {
  const a = await access(prisma, viewer, teamId);
  requireRole(a, MANAGERS);
  requireOpen(a.team);
  return a.team;
}

// ── Admin ──

export async function adminListTeams(q: { q?: string; sport?: string; page: number; pageSize: number }) {
  const where: Prisma.TeamWhereInput = {
    ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { slug: { contains: q.q.toLowerCase() } }] } : {}),
    ...(q.sport ? { sport: { slug: q.sport } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.team.count({ where }),
    prisma.team.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(q),
      include: {
        sport: { select: { name: true, slug: true } },
        city: { select: { name: true } },
        _count: { select: { members: { where: { leftAt: null } } } },
        members: { where: { leftAt: null, role: 'CAPTAIN' }, take: 1, include: memberInclude },
      },
    }),
  ]);
  return {
    total,
    items: rows.map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      logoUrl: t.logoUrl,
      sport: t.sport,
      city: t.city?.name ?? null,
      members: t._count.members,
      captain: t.members[0] ? toPlayerSummary(t.members[0].player) : null,
      archived: Boolean(t.deletedAt),
      isDemo: t.isDemo,
      createdAt: t.createdAt.toISOString(),
    })),
  };
}

/** Admins add a player directly (no invitation); the transfer cooldown does not apply. */
export async function adminAddMember(viewer: Viewer, teamId: string, rivalaId: string) {
  return prisma.$transaction(async (tx) => {
    const target = await tx.player.findFirst({ where: { rivalaId: rivalaId.toUpperCase() }, select: { id: true } });
    if (!target) throw notFound('Player');
    const { member } = await joinTeam(tx, { teamId, playerId: target.id, skipCooldown: true });
    await writeAudit(tx, { actorId: viewer.id, ip: viewer.ip, action: 'team.member.add', entity: 'TeamMember', entityId: member.id, after: member });
    return member;
  });
}
