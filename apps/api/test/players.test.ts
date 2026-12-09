import { beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { applyResult } from '../src/modules/rankings/engine';
import { ageOn } from '../src/modules/players/serialize';
import { asUser, createTestApp, createUser, login, resetDb } from './helpers';
import { createCities, createPlayer, createResult, createSeason, createSport } from './fixtures';

let app: FastifyInstance;

beforeEach(async () => {
  await resetDb();
  app = await createTestApp();
});

const get = (url: string, cookie?: string) => app.inject({ method: 'GET', url: `/api/v1${url}`, headers: cookie ? asUser(cookie) : {} });
const send = (cookie: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url: `/api/v1${url}`, headers: asUser(cookie), ...(payload ? { payload } : {}) });

async function signedIn(roles?: string[]) {
  const user = await createUser({ roles });
  return { user, cookie: await login(app, user.email) };
}

describe('public profile privacy', () => {
  it('leaves hidden fields out of the JSON entirely', async () => {
    const { duhok } = await createCities();
    const { user, cookie } = await signedIn();
    await send(cookie, 'PATCH', '/me/profile', { cityId: duhok.id, dateOfBirth: '1998-04-12', privacy: { showAge: false, showCity: false, showFollowers: false } });
    const res = await get(`/players/${user.username}`);
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.city).toBeNull();
    for (const key of ['dateOfBirth', 'age', 'email', 'phone', 'followers', 'privacy', 'userId']) expect(data).not.toHaveProperty(key);
    expect(res.body).not.toContain('Duhok');
    expect(res.body).not.toContain('1998');
    expect(res.body).not.toContain(user.email);
  });

  it('shows age, city and followers when allowed', async () => {
    const { duhok } = await createCities();
    const { user, cookie } = await signedIn();
    await send(cookie, 'PATCH', '/me/profile', { cityId: duhok.id, dateOfBirth: '1998-04-12', privacy: { showAge: true, showCity: true } });
    const data = (await get(`/players/${user.username}`)).json().data;
    expect(data.city).toBe('Duhok');
    expect(data.country).toBe('Iraq');
    expect(typeof data.age).toBe('number');
    expect(data.followers).toBe(0);
  });

  it('computes age across a birthday', () => {
    const dob = new Date('2000-06-15T00:00:00Z');
    expect(ageOn(dob, new Date('2026-06-14T12:00:00Z'))).toBe(25);
    expect(ageOn(dob, new Date('2026-06-15T00:00:00Z'))).toBe(26);
  });

  it('finds players by username or Rivala ID and hides suspended ones', async () => {
    const { user } = await signedIn();
    const player = await prisma.player.findUniqueOrThrow({ where: { userId: user.id } });
    expect((await get(`/players/${player.rivalaId.toLowerCase()}`)).statusCode).toBe(200);
    await prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });
    expect((await get(`/players/${user.username}`)).statusCode).toBe(404);
  });

  it('refuses a date of birth under the minimum age', async () => {
    const { cookie } = await signedIn();
    const res = await send(cookie, 'PATCH', '/me/profile', { dateOfBirth: new Date().toISOString().slice(0, 10) });
    expect(res.json().error.code).toBe('INVALID_DATE_OF_BIRTH');
  });
});

describe('sports and registration answers', () => {
  const fields = [
    { key: 'position', label: 'Position', type: 'SELECT' as const, options: ['Goalkeeper', 'Defender'], required: true },
    { key: 'foot', label: 'Preferred foot', type: 'SELECT' as const, options: ['Left', 'Right'] },
  ];

  it('validates answers against the sport fields and marks the first sport primary', async () => {
    const sport = await createSport({ fields });
    const { cookie } = await signedIn();
    const missing = await send(cookie, 'PUT', `/me/sports/${sport.id}`, { details: { foot: 'Left' } });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error.details).toHaveProperty('position');
    const wrong = await send(cookie, 'PUT', `/me/sports/${sport.id}`, { details: { position: 'Striker' } });
    expect(wrong.statusCode).toBe(400);
    const okRes = await send(cookie, 'PUT', `/me/sports/${sport.id}`, { details: { position: 'Defender', extra: 'dropped' } });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json().data[0]).toMatchObject({ isPrimary: true, complete: true, answers: { position: 'Defender' } });
  });

  it('keeps old answers readable when a required field is added, then requires it', async () => {
    const sport = await createSport({ fields: [fields[1]] });
    const { cookie } = await signedIn();
    await send(cookie, 'PUT', `/me/sports/${sport.id}`, { details: { foot: 'Right' } });
    await prisma.sportRegistrationField.create({ data: { sportId: sport.id, key: 'position', label: 'Position', type: 'SELECT', options: ['Goalkeeper', 'Defender'], required: true } });
    const list = (await get('/me/sports', cookie)).json().data;
    expect(list[0]).toMatchObject({ complete: false, answers: { foot: 'Right' } });
    expect((await send(cookie, 'PUT', `/me/sports/${sport.id}`, { details: { foot: 'Left' } })).statusCode).toBe(400);
  });

  it('switches primary sport and promotes another when the primary is removed', async () => {
    const [s1, s2] = [await createSport(), await createSport()];
    const { cookie } = await signedIn();
    await send(cookie, 'PUT', `/me/sports/${s1.id}`, { details: {} });
    await send(cookie, 'PUT', `/me/sports/${s2.id}`, { details: {} });
    const after = (await send(cookie, 'POST', `/me/sports/${s2.id}/primary`)).json().data;
    expect(after.find((x: { sport: { id: string } }) => x.sport.id === s2.id).isPrimary).toBe(true);
    const removed = (await send(cookie, 'DELETE', `/me/sports/${s2.id}`)).json().data;
    expect(removed).toHaveLength(1);
    expect(removed[0]).toMatchObject({ isPrimary: true, sport: { id: s1.id } });
  });

  it('lists only players with a sport in the directory', async () => {
    const sport = await createSport();
    const a = await signedIn();
    await signedIn();
    await send(a.cookie, 'PUT', `/me/sports/${sport.id}`, { details: {} });
    const res = await get('/players');
    expect(res.json().meta.total).toBe(1);
    expect(res.json().data[0].handle).toBe(a.user.username);
    expect((await get(`/players?sport=${sport.slug}`)).json().meta.total).toBe(1);
  });

  it('does not find players by a city they hide', async () => {
    const { duhok } = await createCities();
    const sport = await createSport();
    const a = await signedIn();
    await send(a.cookie, 'PUT', `/me/sports/${sport.id}`, { details: {} });
    await send(a.cookie, 'PATCH', '/me/profile', { cityId: duhok.id, privacy: { showCity: false } });
    expect((await get('/players?city=duhok')).json().meta.total).toBe(0);
    await send(a.cookie, 'PATCH', '/me/profile', { privacy: { showCity: true } });
    expect((await get('/players?city=duhok')).json().meta.total).toBe(1);
  });
});

describe('follow', () => {
  it('is idempotent both ways and refuses following yourself', async () => {
    const target = await signedIn();
    const fan = await signedIn();
    for (let i = 0; i < 2; i++) expect((await send(fan.cookie, 'POST', `/players/${target.user.username}/follow`)).json().data.followers).toBe(1);
    expect((await get(`/players/${target.user.username}`, fan.cookie)).json().data.viewer).toEqual({ isSelf: false, following: true });
    for (let i = 0; i < 2; i++) expect((await send(fan.cookie, 'DELETE', `/players/${target.user.username}/follow`)).statusCode).toBe(200);
    expect(await prisma.follower.count()).toBe(0);
    expect((await send(target.cookie, 'POST', `/players/${target.user.username}/follow`)).json().error.code).toBe('CANNOT_FOLLOW_SELF');
  });
});

describe('rankings tables', () => {
  it('lists ranked rows by position and provisional rows separately', async () => {
    const sport = await createSport({ minMatches: 2 });
    await createSeason();
    const [a, b, c] = [await createPlayer(), await createPlayer(), await createPlayer()];
    for (const [h, w] of [[a, b], [a, b], [c, a]] as const) {
      await prisma.$transaction(async (tx) => applyResult(tx, (await createResult({ sportId: sport.id, home: [h.id], away: [w.id], winner: 'HOME' })).id));
    }
    const ranked = (await get(`/rankings?sport=${sport.slug}`)).json();
    expect(ranked.data.subject).toBe('player');
    expect(ranked.data.rows.map((r: { position: number }) => r.position)).toEqual([1, 2]);
    expect(ranked.meta.total).toBe(2);
    const prov = (await get(`/rankings?sport=${sport.slug}&provisional=true`)).json();
    expect(prov.data.rows).toHaveLength(1);
    expect(prov.data.rows[0]).toMatchObject({ position: null, provisional: true });
    expect(prov.data.rows[0].player.id).toBe(c.id);
  });

  it('serves city tables by slug and leaves out players who hide their city', async () => {
    const { duhok } = await createCities();
    const sport = await createSport();
    await createSeason();
    const a = await createPlayer({ cityId: duhok.id, showCity: false });
    const b = await createPlayer({ cityId: duhok.id });
    await prisma.$transaction(async (tx) => applyResult(tx, (await createResult({ sportId: sport.id, home: [a.id], away: [b.id], winner: 'HOME' })).id));
    const res = (await get(`/rankings?sport=${sport.slug}&scope=CITY&ref=duhok`)).json();
    expect(res.data.ref).toEqual({ slug: 'duhok', name: 'Duhok' });
    expect(res.data.rows.map((r: { player: { id: string } }) => r.player.id)).toEqual([b.id]);
    expect(res.data.rows[0].position).toBe(1);
    expect((await get(`/rankings?sport=${sport.slug}&scope=COUNTRY&ref=iq`)).json().data.rows).toHaveLength(2);
    expect((await get(`/rankings?sport=${sport.slug}&scope=CITY`)).json().error.code).toBe('MISSING_REF');
  });

  it('moves a player into their new city table when they change city', async () => {
    const { duhok, erbil } = await createCities();
    const sport = await createSport();
    await createSeason();
    const mover = await signedIn();
    const moverPlayer = await prisma.player.findUniqueOrThrow({ where: { userId: mover.user.id } });
    await send(mover.cookie, 'PATCH', '/me/profile', { cityId: duhok.id });
    const other = await createPlayer({ cityId: duhok.id });
    await prisma.$transaction(async (tx) => applyResult(tx, (await createResult({ sportId: sport.id, home: [moverPlayer.id], away: [other.id], winner: 'HOME' })).id));
    await send(mover.cookie, 'PATCH', '/me/profile', { cityId: erbil.id });
    const erbilRows = (await get(`/rankings?sport=${sport.slug}&scope=CITY&ref=erbil`)).json().data.rows;
    expect(erbilRows.map((r: { player: { id: string }; position: number }) => [r.player.id, r.position])).toEqual([[moverPlayer.id, 1]]);
    const duhokRows = (await get(`/rankings?sport=${sport.slug}&scope=CITY&ref=duhok`)).json().data.rows;
    expect(duhokRows.map((r: { player: { id: string }; position: number }) => [r.player.id, r.position])).toEqual([[other.id, 1]]);
  });

  it('shows a player sport page with scopes, history and results', async () => {
    const { duhok } = await createCities();
    const sport = await createSport();
    await createSeason();
    const a = await signedIn();
    const ap = await prisma.player.findUniqueOrThrow({ where: { userId: a.user.id } });
    await send(a.cookie, 'PATCH', '/me/profile', { cityId: duhok.id });
    const b = await createPlayer();
    await prisma.$transaction(async (tx) => applyResult(tx, (await createResult({ sportId: sport.id, home: [ap.id], away: [b.id], winner: 'HOME' })).id));
    const data = (await get(`/players/${a.user.username}/sports/${sport.slug}`)).json().data;
    expect(data.rankings.map((r: { scope: string; label: string | null }) => [r.scope, r.label])).toEqual([['GLOBAL', null], ['COUNTRY', 'Iraq'], ['CITY', 'Duhok']]);
    expect(data.history).toEqual([expect.objectContaining({ points: 1216, position: 1, kind: 'match' })]);
    expect(data.recentResults).toHaveLength(1);
  });
});

describe('admin rankings and players', () => {
  it('lets rankings.write adjust with a reason and lists the history', async () => {
    const admin = await signedIn(['super_admin']);
    const sport = await createSport();
    const season = await createSeason();
    const a = await createPlayer();
    const res = await send(admin.cookie, 'POST', '/admin/rankings/adjustments', { sportId: sport.id, seasonId: season.id, playerId: a.id, pointsDelta: 30, reason: 'Opening bonus for league founders' });
    expect(res.statusCode).toBe(201);
    expect(res.json().data).toMatchObject({ pointsBefore: 1200, pointsAfter: 1230 });
    const hist = (await get(`/admin/rankings/history?sportId=${sport.id}`, admin.cookie)).json();
    expect(hist.data[0]).toMatchObject({ kind: 'adjustment', reason: 'Opening bonus for league founders', actor: admin.user.username });
    const short = await send(admin.cookie, 'POST', '/admin/rankings/adjustments', { sportId: sport.id, seasonId: season.id, playerId: a.id, pointsDelta: 30, reason: 'meh' });
    expect(short.statusCode).toBe(400);
  });

  it('forbids players from admin player and ranking routes', async () => {
    const p = await signedIn();
    const id = crypto.randomUUID();
    for (const [method, url] of [
      ['GET', '/admin/players'],
      ['GET', `/admin/players/${id}`],
      ['PATCH', `/admin/players/${id}`],
      ['DELETE', `/admin/players/${id}/avatar`],
      ['POST', '/admin/rankings/adjustments'],
      ['POST', '/admin/rankings/recompute'],
      ['GET', '/admin/rankings/history'],
    ] as const) {
      const res = method === 'GET' ? await get(url, p.cookie) : await send(p.cookie, method, url, method === 'DELETE' ? undefined : {});
      expect(res.statusCode, `${method} ${url}`).toBe(403);
    }
  });

  it('shows admins the private record and audits edits', async () => {
    const admin = await signedIn(['super_admin']);
    const target = await signedIn();
    const player = await prisma.player.findUniqueOrThrow({ where: { userId: target.user.id } });
    const full = (await get(`/admin/players/${player.id}`, admin.cookie)).json().data;
    expect(full.private.email).toBe(target.user.email);
    const res = await send(admin.cookie, 'PATCH', `/admin/players/${player.id}`, { headline: 'Captain of the North' });
    expect(res.json().data.headline).toBe('Captain of the North');
    expect(await prisma.auditLog.count({ where: { action: 'player.update', entityId: player.id } })).toBe(1);
  });
});
