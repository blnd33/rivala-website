import { beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { asUser, createTestApp, createUser, login, resetDb } from './helpers';
import { createSport } from './fixtures';

let app: FastifyInstance;

beforeEach(async () => {
  await resetDb();
  app = await createTestApp();
});

const get = (url: string, cookie?: string) => app.inject({ method: 'GET', url: `/api/v1${url}`, headers: cookie ? asUser(cookie) : {} });
const send = (cookie: string, method: 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url: `/api/v1${url}`, headers: asUser(cookie), ...(payload ? { payload } : method === 'POST' ? { payload: {} } : {}) });

interface Person {
  userId: string;
  cookie: string;
  playerId: string;
  rivalaId: string;
}

async function person(sportIds: string[] = [], roles?: string[]): Promise<Person> {
  const user = await createUser({ roles });
  const cookie = await login(app, user.email);
  const player = await prisma.player.findUniqueOrThrow({ where: { userId: user.id } });
  for (const sportId of sportIds) await prisma.playerSport.create({ data: { playerId: player.id, sportId } });
  return { userId: user.id, cookie, playerId: player.id, rivalaId: player.rivalaId };
}

async function setup() {
  const football = await createSport({ type: 'TEAM', teamSize: 2, method: 'SEASONAL', parameters: { win: 3, draw: 1, loss: 0 } });
  const captain = await person([football.id]);
  const res = await send(captain.cookie, 'POST', '/teams', { name: 'Zakho Lions', sportId: football.id });
  expect(res.statusCode).toBe(201);
  return { football, captain, team: res.json().data as { id: string; slug: string } };
}

/** Invites and accepts, returning the new member's id. */
async function addMember(team: { id: string }, captain: Person, p: Person) {
  const inv = await send(captain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: p.rivalaId });
  expect(inv.statusCode, inv.body).toBe(201);
  const acc = await send(p.cookie, 'POST', `/team-invitations/${inv.json().data.id}/accept`);
  expect(acc.statusCode, acc.body).toBe(200);
  return (await prisma.teamMember.findFirstOrThrow({ where: { teamId: team.id, playerId: p.playerId, leftAt: null } })).id;
}

const hasRole = async (userId: string, key: string) => (await prisma.userRole.count({ where: { userId, role: { key } } })) > 0;

describe('creating teams', () => {
  it('makes the creator captain and grants the team_captain role', async () => {
    const { captain, team } = await setup();
    expect(team.slug).toBe('zakho-lions');
    const data = (await get(`/teams/${team.slug}`, captain.cookie)).json().data;
    expect(data.roster).toHaveLength(1);
    expect(data.roster[0].role).toBe('CAPTAIN');
    expect(data.viewer).toMatchObject({ role: 'CAPTAIN', canManage: true, isCaptain: true });
    expect(await hasRole(captain.userId, 'team_captain')).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: 'team.create' } })).toBe(1);
  });

  it('refuses individual sports, unregistered sports and a second team in the same sport', async () => {
    const padel = await createSport({ type: 'DOUBLES' });
    const { football, captain } = await setup();
    const p = await person([padel.id]);
    expect((await send(p.cookie, 'POST', '/teams', { name: 'Pair', sportId: padel.id })).json().error.code).toBe('TEAM_SPORT_ONLY');
    expect((await send(p.cookie, 'POST', '/teams', { name: 'New', sportId: football.id })).json().error.code).toBe('SPORT_NOT_REGISTERED');
    expect((await send(captain.cookie, 'POST', '/teams', { name: 'Again', sportId: football.id })).json().error.code).toBe('ALREADY_IN_TEAM');
  });

  it('gives a team with a taken name a different slug', async () => {
    const { football } = await setup();
    const other = await person([football.id]);
    const res = await send(other.cookie, 'POST', '/teams', { name: 'Zakho Lions', sportId: football.id });
    expect(res.json().data.slug).toMatch(/^zakho-lions-[a-z0-9]+$/);
  });
});

describe('who may manage a team', () => {
  it('allows captain, vice-captain and teams.write; refuses members, other captains and strangers', async () => {
    const { football, captain, team } = await setup();
    const vice = await person([football.id]);
    const member = await person([football.id]);
    const viceId = await addMember(team, captain, vice);
    await addMember(team, captain, member);
    await send(captain.cookie, 'PATCH', `/teams/${team.id}/members/${viceId}`, { role: 'VICE_CAPTAIN' });
    const otherCaptain = await person([football.id]);
    await send(otherCaptain.cookie, 'POST', '/teams', { name: 'Duhok Eagles', sportId: football.id });
    const stranger = await person([football.id]);
    const admin = await person([], ['super_admin']);

    const tryEdit = (p: Person) => send(p.cookie, 'PATCH', `/teams/${team.id}`, { description: `edited by ${p.rivalaId}` });
    expect((await tryEdit(captain)).statusCode).toBe(200);
    expect((await tryEdit(vice)).statusCode).toBe(200);
    expect((await tryEdit(admin)).statusCode).toBe(200);
    for (const p of [member, otherCaptain, stranger]) {
      const res = await tryEdit(p);
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('NOT_CAPTAIN');
    }
    const anonymous = await app.inject({ method: 'PATCH', url: `/api/v1/teams/${team.id}`, payload: {}, headers: { origin: 'http://localhost:3000', 'x-rivala-csrf': '1' } });
    expect(anonymous.statusCode).toBe(401);

    // Captain-only actions.
    expect((await send(vice.cookie, 'POST', `/teams/${team.id}/captain`, { memberId: viceId })).statusCode).toBe(403);
    expect((await send(vice.cookie, 'DELETE', `/teams/${team.id}`)).statusCode).toBe(403);
    expect((await send(otherCaptain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: stranger.rivalaId })).statusCode).toBe(403);
  });

  it('lets members set their own number but not someone else’s, and keeps numbers unique', async () => {
    const { football, captain, team } = await setup();
    const a = await person([football.id]);
    const b = await person([football.id]);
    const aId = await addMember(team, captain, a);
    const bId = await addMember(team, captain, b);
    expect((await send(a.cookie, 'PATCH', `/teams/${team.id}/members/${aId}`, { number: 10, position: 'Striker' })).statusCode).toBe(200);
    expect((await send(a.cookie, 'PATCH', `/teams/${team.id}/members/${bId}`, { number: 9 })).statusCode).toBe(403);
    expect((await send(captain.cookie, 'PATCH', `/teams/${team.id}/members/${bId}`, { number: 10 })).json().error.code).toBe('NUMBER_TAKEN');
  });
});

describe('invitations and requests', () => {
  it('runs a join request through to membership and notifies both sides', async () => {
    const { football, captain, team } = await setup();
    const p = await person([football.id]);
    const req = await send(p.cookie, 'POST', `/teams/${team.id}/requests`, { message: 'I play left back' });
    expect(req.statusCode).toBe(201);
    expect(await prisma.notification.count({ where: { userId: captain.userId, type: 'team.requested' } })).toBe(1);
    const inbox = (await get('/me/teams', captain.cookie)).json().data.teamInbox;
    expect(inbox).toHaveLength(1);
    expect((await send(p.cookie, 'POST', `/team-invitations/${req.json().data.id}/accept`)).statusCode).toBe(403);
    expect((await send(captain.cookie, 'POST', `/team-invitations/${req.json().data.id}/accept`)).statusCode).toBe(200);
    expect(await prisma.notification.count({ where: { userId: p.userId, type: 'team.accepted' } })).toBe(1);
    expect(await prisma.teamMember.count({ where: { teamId: team.id, leftAt: null } })).toBe(2);
  });

  it('refuses a duplicate pending invitation and answers to closed ones', async () => {
    const { football, captain, team } = await setup();
    const p = await person([football.id]);
    const first = await send(captain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: p.rivalaId });
    const again = await send(captain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: p.rivalaId });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('INVITATION_STATE');
    expect(await prisma.notification.count({ where: { userId: p.userId, type: 'team.invited' } })).toBe(1);
    await send(p.cookie, 'POST', `/team-invitations/${first.json().data.id}/reject`);
    expect((await send(p.cookie, 'POST', `/team-invitations/${first.json().data.id}/accept`)).json().error.code).toBe('INVITATION_STATE');
  });

  it('treats an expired invitation as closed', async () => {
    const { football, captain, team } = await setup();
    const p = await person([football.id]);
    const inv = (await send(captain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: p.rivalaId })).json().data;
    await prisma.teamInvitation.update({ where: { id: inv.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await send(p.cookie, 'POST', `/team-invitations/${inv.id}/accept`)).json().error.code).toBe('INVITATION_STATE');
    // A new invitation can replace the expired one.
    expect((await send(captain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: p.rivalaId })).statusCode).toBe(201);
  });

  it('lets only the sender cancel', async () => {
    const { football, captain, team } = await setup();
    const p = await person([football.id]);
    const inv = (await send(captain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: p.rivalaId })).json().data;
    expect((await send(p.cookie, 'POST', `/team-invitations/${inv.id}/cancel`)).statusCode).toBe(403);
    expect((await send(captain.cookie, 'POST', `/team-invitations/${inv.id}/cancel`)).json().data.status).toBe('CANCELLED');
  });
});

describe('roster rules', () => {
  it('never lets a player hold two active places in one sport, even when accepting two invitations at once', async () => {
    const { football, captain, team } = await setup();
    const other = await person([football.id]);
    const otherTeam = (await send(other.cookie, 'POST', '/teams', { name: 'Erbil Stars', sportId: football.id })).json().data;
    const p = await person([football.id]);
    const i1 = (await send(captain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: p.rivalaId })).json().data;
    const i2 = (await send(other.cookie, 'POST', `/teams/${otherTeam.id}/invitations`, { rivalaId: p.rivalaId })).json().data;
    const results = await Promise.all([
      send(p.cookie, 'POST', `/team-invitations/${i1.id}/accept`),
      send(p.cookie, 'POST', `/team-invitations/${i2.id}/accept`),
    ]);
    const codes = results.map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 409]);
    expect(['INVITATION_STATE', 'TRANSFER_COOLDOWN']).toContain(results.find((r) => r.statusCode === 409)!.json().error.code);
    expect(await prisma.teamMember.count({ where: { playerId: p.playerId, leftAt: null } })).toBe(1);
  });

  it('refuses a full roster', async () => {
    const { football, captain, team } = await setup();
    // teamSize 2 × rosterFactor 2 = 4 places.
    for (let i = 0; i < 3; i++) await addMember(team, captain, await person([football.id]));
    const fifth = await person([football.id]);
    const inv = (await send(captain.cookie, 'POST', `/teams/${team.id}/invitations`, { rivalaId: fifth.rivalaId })).json().data;
    expect((await send(fifth.cookie, 'POST', `/team-invitations/${inv.id}/accept`)).json().error.code).toBe('ROSTER_FULL');
  });

  it('applies the transfer cooldown, then moves the player and ends the old membership', async () => {
    const { football, captain, team } = await setup();
    const other = await person([football.id]);
    const otherTeam = (await send(other.cookie, 'POST', '/teams', { name: 'Erbil Stars', sportId: football.id })).json().data;
    const p = await person([football.id]);
    await addMember(team, captain, p);
    const inv = (await send(other.cookie, 'POST', `/teams/${otherTeam.id}/invitations`, { rivalaId: p.rivalaId })).json().data;
    expect((await send(p.cookie, 'POST', `/team-invitations/${inv.id}/accept`)).json().error.code).toBe('TRANSFER_COOLDOWN');

    // The refused accept changed nothing, so the invitation is still open once the cooldown has passed.
    await prisma.teamMember.updateMany({ where: { playerId: p.playerId, leftAt: null }, data: { joinedAt: new Date(Date.now() - 30 * 86400000) } });
    expect((await send(p.cookie, 'POST', `/team-invitations/${inv.id}/accept`)).statusCode).toBe(200);
    const rows = await prisma.teamMember.findMany({ where: { playerId: p.playerId } });
    expect(rows.find((r) => r.teamId === team.id)?.leftAt).not.toBeNull();
    expect(rows.find((r) => r.teamId === otherTeam.id)?.leftAt).toBeNull();
  });

  it('blocks removing a sport while in a team in it', async () => {
    const { football, captain } = await setup();
    expect((await send(captain.cookie, 'DELETE', `/me/sports/${football.id}`)).json().error.code).toBe('IN_TEAM');
  });
});

describe('captaincy and leaving', () => {
  it('requires the captain to hand over before leaving, then swaps roles and the team_captain role', async () => {
    const { football, captain, team } = await setup();
    const vice = await person([football.id]);
    const viceId = await addMember(team, captain, vice);
    await send(captain.cookie, 'PATCH', `/teams/${team.id}/members/${viceId}`, { role: 'VICE_CAPTAIN' });
    expect((await send(captain.cookie, 'POST', `/teams/${team.id}/leave`)).json().error.code).toBe('CAPTAIN_MUST_HAND_OVER');

    expect((await send(captain.cookie, 'POST', `/teams/${team.id}/captain`, { memberId: viceId })).statusCode).toBe(200);
    const roles = await prisma.teamMember.findMany({ where: { teamId: team.id, leftAt: null }, select: { playerId: true, role: true } });
    expect(roles.find((r) => r.playerId === vice.playerId)?.role).toBe('CAPTAIN');
    expect(roles.find((r) => r.playerId === captain.playerId)?.role).toBe('VICE_CAPTAIN');
    expect(await hasRole(vice.userId, 'team_captain')).toBe(true);
    expect(await hasRole(captain.userId, 'team_captain')).toBe(false);
    expect(await prisma.notification.count({ where: { userId: vice.userId, type: 'team.captaincy' } })).toBe(1);

    expect((await send(captain.cookie, 'POST', `/teams/${team.id}/leave`)).json().data).toEqual({ left: true, archived: false });
  });

  it('archives the team when the last member leaves and keeps its page', async () => {
    const { captain, team } = await setup();
    expect((await send(captain.cookie, 'POST', `/teams/${team.id}/leave`)).json().data).toEqual({ left: true, archived: true });
    const page = (await get(`/teams/${team.slug}`)).json().data;
    expect(page.archived).toBe(true);
    expect(page.roster).toHaveLength(0);
    expect(page.former).toHaveLength(1);
    expect((await get('/teams')).json().meta.total).toBe(0);
    expect(await hasRole(captain.userId, 'team_captain')).toBe(false);
  });

  it('notifies a removed member; vice-captains cannot remove each other', async () => {
    const { football, captain, team } = await setup();
    const v1 = await person([football.id]);
    const v2 = await person([football.id]);
    const v1Id = await addMember(team, captain, v1);
    const v2Id = await addMember(team, captain, v2);
    for (const id of [v1Id, v2Id]) await send(captain.cookie, 'PATCH', `/teams/${team.id}/members/${id}`, { role: 'VICE_CAPTAIN' });
    expect((await send(v1.cookie, 'DELETE', `/teams/${team.id}/members/${v2Id}`)).statusCode).toBe(403);
    expect((await send(captain.cookie, 'DELETE', `/teams/${team.id}/members/${v2Id}`)).statusCode).toBe(200);
    expect(await prisma.notification.count({ where: { userId: v2.userId, type: 'team.removed' } })).toBe(1);
  });
});

describe('admin', () => {
  it('lists teams including archived ones and adds members without the cooldown', async () => {
    const { football, captain, team } = await setup();
    const admin = await person([], ['super_admin']);
    const p = await person([football.id]);
    const add = await send(admin.cookie, 'POST', `/admin/teams/${team.id}/members`, { rivalaId: p.rivalaId });
    expect(add.statusCode).toBe(201);
    await send(captain.cookie, 'POST', `/teams/${team.id}/captain`, { memberId: add.json().data.id });
    const list = (await get('/admin/teams', admin.cookie)).json();
    expect(list.data[0]).toMatchObject({ slug: team.slug, members: 2 });
    const player = await person();
    expect((await get('/admin/teams', player.cookie)).statusCode).toBe(403);
  });
});
