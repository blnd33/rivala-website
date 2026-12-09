import { beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { applyResult } from '../src/modules/rankings/engine';
import { carriedPoints } from '../src/modules/seasons/service';
import { asUser, createTestApp, createUser, login, resetDb } from './helpers';
import { createPlayer, createResult, createSeason, createSport } from './fixtures';

let app: FastifyInstance;
let admin: string;
let player: string;

beforeEach(async () => {
  await resetDb();
  app = await createTestApp();
  const a = await createUser({ roles: ['super_admin'] });
  const p = await createUser({ roles: ['player'] });
  admin = await login(app, a.email);
  player = await login(app, p.email);
});

const call = (cookie: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url: `/api/v1${url}`, headers: asUser(cookie), ...(payload ? { payload } : {}) });

const draft = (slug: string, extra: object = {}) =>
  call(admin, 'POST', '/admin/seasons', { name: `Season ${slug}`, slug, startsAt: '2027-01-01', endsAt: '2027-12-31', ...extra });

describe('season lifecycle', () => {
  it('creates drafts, activates, closes and archives with an audit row each', async () => {
    const res = await draft('s-2027');
    expect(res.statusCode).toBe(201);
    const id = res.json().data.id;
    expect(res.json().data.status).toBe('DRAFT');
    expect((await call(admin, 'POST', `/admin/seasons/${id}/activate`)).json().data.status).toBe('ACTIVE');
    expect((await call(admin, 'POST', `/admin/seasons/${id}/close`)).json().data.status).toBe('CLOSED');
    expect((await call(admin, 'POST', `/admin/seasons/${id}/archive`)).json().data.status).toBe('ARCHIVED');
    const actions = (await prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } })).map((a) => a.action);
    expect(actions).toEqual(['season.create', 'season.activate', 'season.close', 'season.archive']);
  });

  it('refuses a second active season and a second activation', async () => {
    const one = (await draft('one')).json().data.id;
    const two = (await draft('two')).json().data.id;
    expect((await call(admin, 'POST', `/admin/seasons/${one}/activate`)).statusCode).toBe(200);
    const again = await call(admin, 'POST', `/admin/seasons/${one}/activate`);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('SEASON_STATE');
    const other = await call(admin, 'POST', `/admin/seasons/${two}/activate`);
    expect(other.statusCode).toBe(409);
    expect(other.json().error.code).toBe('SEASON_STATE');
  });

  it('only edits dates of drafts and only deletes drafts', async () => {
    const id = (await draft('edit')).json().data.id;
    expect((await call(admin, 'PATCH', `/admin/seasons/${id}`, { endsAt: '2027-11-30' })).statusCode).toBe(200);
    await call(admin, 'POST', `/admin/seasons/${id}/activate`);
    expect((await call(admin, 'PATCH', `/admin/seasons/${id}`, { endsAt: '2027-10-30' })).json().error.code).toBe('SEASON_STATE');
    expect((await call(admin, 'PATCH', `/admin/seasons/${id}`, { name: 'Spring League' })).json().data.name).toBe('Spring League');
    expect((await call(admin, 'DELETE', `/admin/seasons/${id}`)).json().error.code).toBe('SEASON_STATE');
  });

  it('lists only active and closed seasons publicly', async () => {
    await createSeason({ status: 'DRAFT' });
    await createSeason({ status: 'ACTIVE' });
    await createSeason({ status: 'CLOSED' });
    await createSeason({ status: 'ARCHIVED' });
    const res = await app.inject({ method: 'GET', url: '/api/v1/seasons' });
    expect(res.json().data.map((s: { status: string }) => s.status).sort()).toEqual(['ACTIVE', 'CLOSED']);
  });

  it('forbids players from every admin season route', async () => {
    const id = (await createSeason({ status: 'DRAFT' })).id;
    for (const [method, url] of [
      ['GET', '/admin/seasons'],
      ['POST', '/admin/seasons'],
      ['PATCH', `/admin/seasons/${id}`],
      ['DELETE', `/admin/seasons/${id}`],
      ['POST', `/admin/seasons/${id}/activate`],
      ['POST', `/admin/seasons/${id}/close`],
      ['POST', `/admin/seasons/${id}/archive`],
    ] as const) {
      const res = await call(player, method, url, method === 'GET' || method === 'DELETE' ? undefined : {});
      expect(res.statusCode, `${method} ${url}`).toBe(403);
    }
  });
});

describe('carryover', () => {
  it('computes soft, hard and no reset', () => {
    expect(carriedPoints({ reset: 'soft', carryoverPercent: 50 }, 1200, 1400)).toBe(1300);
    expect(carriedPoints({ reset: 'soft', carryoverPercent: 50 }, 1200, 1000)).toBe(1100);
    expect(carriedPoints({ reset: 'hard', carryoverPercent: 50 }, 1200, 1400)).toBe(1200);
    expect(carriedPoints({ reset: 'none', carryoverPercent: 50 }, 1200, 1400)).toBe(1400);
  });

  it('carries ratings into the new season once, keeps established, and resets counters', async () => {
    const elo = await createSport({ minMatches: 1 });
    const seasonal = await createSport({ method: 'SEASONAL', parameters: { win: 3, draw: 1, loss: 0 } });
    const old = await createSeason({ status: 'ACTIVE', slug: 'old' });
    const [a, b] = [await createPlayer(), await createPlayer()];
    for (const sport of [elo, seasonal]) {
      const r = await createResult({ sportId: sport.id, seasonId: old.id, home: [a.id], away: [b.id], winner: 'HOME' });
      await prisma.$transaction((tx) => applyResult(tx, r.id));
    }
    await call(admin, 'POST', `/admin/seasons/${old.id}/close`);

    const id = (await draft('new', { carryover: { reset: 'soft', carryoverPercent: 50 } })).json().data.id;
    expect((await call(admin, 'POST', `/admin/seasons/${id}/activate`)).statusCode).toBe(200);

    const rows = await prisma.ranking.findMany({ where: { seasonId: id, scope: 'GLOBAL' } });
    expect(rows.every((r) => r.sportId === elo.id)).toBe(true);
    const ra = rows.find((r) => r.playerId === a.id)!;
    expect(ra).toMatchObject({ points: 1208, matches: 0, wins: 0, established: true, provisional: false, position: 1 });
    expect(rows.find((r) => r.playerId === b.id)).toMatchObject({ points: 1192, position: 2 });
    const history = await prisma.rankingHistory.findMany({ where: { seasonId: id } });
    expect(history).toHaveLength(2);
    expect(history.every((h) => h.reason === `carryover:${old.id}`)).toBe(true);
  });

  it('stops ranking changes once a season is closed', async () => {
    const sport = await createSport();
    const season = await createSeason({ status: 'ACTIVE' });
    const [a, b] = [await createPlayer(), await createPlayer()];
    const r = await createResult({ sportId: sport.id, seasonId: season.id, home: [a.id], away: [b.id], winner: 'HOME' });
    await call(admin, 'POST', `/admin/seasons/${season.id}/close`);
    await expect(prisma.$transaction((tx) => applyResult(tx, r.id))).rejects.toMatchObject({ code: 'SEASON_CLOSED' });
  });
});
