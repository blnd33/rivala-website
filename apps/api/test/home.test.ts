import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { invalidateHomeCache } from '../src/modules/home/service';
import { asUser, createLocation, createTestApp, createUser, login, resetDb } from './helpers';

let app: FastifyInstance;

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await app.close();
});

async function seedMini() {
  const { city } = await createLocation();
  const sport = await prisma.sport.create({ data: { name: 'Padel', slug: 'padel', type: 'DOUBLES', teamSize: 2, icon: 'padel' } });
  const p1 = await prisma.player.create({ data: {} });
  const p2 = await prisma.player.create({ data: {} });
  const u = await createUser();
  await prisma.userProfile.update({ where: { userId: u.id }, data: { cityId: city.id } });
  const base = { sportId: sport.id, scheduledAt: new Date() };
  const completed = await prisma.match.create({
    data: { ...base, status: 'COMPLETED', endedAt: new Date(), participants: { create: [{ side: 'HOME', playerId: p1.id }, { side: 'AWAY', playerId: p2.id }] } },
  });
  await prisma.matchResult.create({
    data: { matchId: completed.id, status: 'APPROVED', approvedKey: completed.id, homeScore: 2, awayScore: 1, winnerSide: 'HOME', breakdown: { sets: [[6, 4], [3, 6], [7, 5]] } },
  });
  await prisma.match.create({ data: { ...base, status: 'SCHEDULED', scheduledAt: new Date(Date.now() + 86400000) } });
  await prisma.match.create({
    data: { ...base, status: 'LIVE', liveScore: { home: 1, away: 0 }, participants: { create: [{ side: 'HOME', playerId: p1.id }, { side: 'AWAY', playerId: p2.id }] } },
  });
  return { sport, city };
}

describe('GET /home', () => {
  it('returns empty sections and zero stats on a fresh platform', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/home' });
    expect(res.statusCode).toBe(200);
    const home = res.json().data;
    for (const key of ['sports', 'liveMatches', 'topPlayers', 'topTeams', 'upcomingTournaments', 'recentResults', 'featuredVenues', 'latestNews']) {
      expect(home[key]).toEqual([]);
    }
    expect(home.featuredPlayer).toBeNull();
    expect(home.stats).toEqual({ players: 0, teams: 0, completedMatches: 0, activeTournaments: 0, sports: 0, cities: 0 });
  });

  it('counts platform statistics from the database', async () => {
    await seedMini();
    invalidateHomeCache();
    const home = (await app.inject({ method: 'GET', url: '/api/v1/home' })).json().data;
    expect(home.stats).toEqual({ players: 3, teams: 0, completedMatches: 1, activeTournaments: 0, sports: 1, cities: 1 });
  });

  it('shows live matches with their score and recent results with the set breakdown', async () => {
    await seedMini();
    invalidateHomeCache();
    const home = (await app.inject({ method: 'GET', url: '/api/v1/home' })).json().data;
    expect(home.liveMatches).toHaveLength(1);
    expect(home.liveMatches[0]).toMatchObject({ status: 'LIVE', home: { score: 1 }, away: { score: 0 } });
    expect(home.recentResults).toHaveLength(1);
    expect(home.recentResults[0]).toMatchObject({ home: { score: 2 }, away: { score: 1 }, detail: '6-4 3-6 7-5' });
  });

  it('does not count soft-deleted teams or disabled sports', async () => {
    const { sport } = await seedMini();
    await prisma.team.create({ data: { name: 'Old', slug: 'old', sportId: sport.id, deletedAt: new Date() } });
    await prisma.sport.create({ data: { name: 'Snooker', slug: 'snooker', type: 'INDIVIDUAL', icon: 'snooker', enabled: false } });
    invalidateHomeCache();
    const home = (await app.inject({ method: 'GET', url: '/api/v1/home' })).json().data;
    expect(home.stats.teams).toBe(0);
    expect(home.stats.sports).toBe(1);
  });
});

describe('GET /admin/dashboard', () => {
  it('summarizes the platform for administrators', async () => {
    await seedMini();
    const admin = await createUser({ roles: ['admin'] });
    const cookie = await login(app, admin.email);
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/dashboard', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const d = res.json().data;
    expect(d.totals).toMatchObject({ users: 2, completedMatches: 1, upcomingMatches: 1, teams: 0 });
    expect(d.newRegistrations).toBe(2);
    expect(Array.isArray(d.userGrowth)).toBe(true);
    expect(d.userGrowth.reduce((n: number, p: { count: number }) => n + p.count, 0)).toBe(2);
    expect(d.pending).toEqual({ matchApprovals: 0, tournamentRegistrations: 0 });
  });

  it('counts registrations only inside the requested period', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const old = await createUser();
    await prisma.user.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 60 * 86400000) } });
    const cookie = await login(app, admin.email);
    const get = (q: string) => app.inject({ method: 'GET', url: `/api/v1/admin/dashboard?${q}`, headers: { cookie } });

    const last7 = (await get(`from=${new Date(Date.now() - 7 * 86400000).toISOString()}`)).json().data;
    expect(last7.newRegistrations).toBe(1);
    const last90 = (await get(`from=${new Date(Date.now() - 90 * 86400000).toISOString()}`)).json().data;
    expect(last90.newRegistrations).toBe(2);
    expect(last90.range.from.slice(0, 10)).toBe(new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10));
  });

  it('rejects a period that runs backwards or is longer than two years', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const cookie = await login(app, admin.email);
    const get = (q: string) => app.inject({ method: 'GET', url: `/api/v1/admin/dashboard?${q}`, headers: { cookie } });
    const backwards = await get('from=2026-06-01T00:00:00Z&to=2026-05-01T00:00:00Z');
    expect(backwards.statusCode).toBe(400);
    expect(backwards.json().error.code).toBe('INVALID_RANGE');
    expect((await get('from=2020-01-01T00:00:00Z&to=2026-01-01T00:00:00Z')).json().error.code).toBe('INVALID_RANGE');
  });
});

describe('home cache after admin writes', () => {
  async function adminCookie() {
    const admin = await createUser({ roles: ['super_admin'], username: 'boss' });
    return login(app, admin.username);
  }

  it('drops a sport from /home as soon as an admin disables it', async () => {
    const { sport } = await seedMini();
    invalidateHomeCache();
    expect((await app.inject({ method: 'GET', url: '/api/v1/home' })).json().data.sports).toHaveLength(1);
    const cookie = await adminCookie();
    const res = await app.inject({ method: 'PATCH', url: `/api/v1/admin/sports/${sport.id}/status`, headers: asUser(cookie), payload: { enabled: false } });
    expect(res.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/v1/home' })).json().data.sports).toHaveLength(0);
  });

  it('shows new homepage banners as soon as an admin saves them', async () => {
    invalidateHomeCache();
    expect((await app.inject({ method: 'GET', url: '/api/v1/home' })).json().data.banners).toEqual([]);
    const cookie = await adminCookie();
    const banners = [{ imageUrl: 'https://images.example.com/a.jpg', alt: 'Padel court at night' }];
    const res = await app.inject({
      method: 'PUT', url: '/api/v1/admin/settings/homepage', headers: asUser(cookie),
      payload: { value: { banners, featuredPlayerId: null, featuredVenueIds: [], featuredTournamentIds: [] } },
    });
    expect(res.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/v1/home' })).json().data.banners).toEqual(banners);
  });
});

describe('GET /admin/homepage-options', () => {
  it('lists players, venues and upcoming tournaments an admin can feature', async () => {
    const { sport, city } = await seedMini();
    const cup = { format: 'SINGLE_ELIMINATION' as const, participantKind: 'DOUBLES' as const, maxParticipants: 16 };
    await prisma.venue.create({ data: { name: 'Erbil Padel Club', slug: 'erbil-padel-club', cityId: city.id } });
    await prisma.venue.create({ data: { name: 'Gone Hall', slug: 'gone-hall', deletedAt: new Date() } });
    await prisma.tournament.create({ data: { ...cup, name: 'Winter Cup', slug: 'winter-cup', sportId: sport.id, status: 'REGISTRATION_OPEN', startsAt: new Date(Date.now() + 7 * 86400000) } });
    await prisma.tournament.create({ data: { ...cup, name: 'Old Cup', slug: 'old-cup', sportId: sport.id, status: 'COMPLETED', startsAt: new Date(Date.now() - 30 * 86400000) } });
    const admin = await createUser({ roles: ['super_admin'], username: 'boss' });
    const cookie = await login(app, admin.username);
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/homepage-options', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const d = res.json().data;
    expect(d.players.map((p: { label: string }) => p.label)).toContain('Test boss');
    expect(d.venues).toEqual([{ id: expect.any(String), label: 'Erbil Padel Club' }]);
    expect(d.tournaments).toEqual([{ id: expect.any(String), label: 'Winter Cup' }]);
  });

  it('is closed to roles without settings.write', async () => {
    const editor = await createUser({ roles: ['news_editor'] });
    const cookie = await login(app, editor.username);
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/homepage-options', headers: { cookie } });
    expect(res.statusCode).toBe(403);
  });
});
