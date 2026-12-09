import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { asUser, createLocation, createTestApp, createUser, login, resetDb } from './helpers';

let app: FastifyInstance;
let adminCookie: string;

const padel = {
  name: 'Padel',
  slug: 'padel',
  type: 'DOUBLES',
  teamSize: 2,
  icon: 'padel',
  scoringSchema: { unit: 'sets', bestOf: 3 },
  ranking: { method: 'ELO', parameters: { kFactor: 32, initial: 1200 }, minMatches: 5 },
  statDefinitions: [{ key: 'setsWon', label: 'Sets won' }],
  registrationFields: [{ key: 'courtSide', label: 'Preferred court side', type: 'SELECT', options: ['Left', 'Right'] }],
};

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await resetDb();
  const admin = await createUser({ roles: ['admin'] });
  adminCookie = await login(app, admin.email);
});
afterAll(async () => {
  await app.close();
});

async function createSport(payload: Record<string, unknown> = padel) {
  return app.inject({ method: 'POST', url: '/api/v1/admin/sports', headers: asUser(adminCookie), payload });
}

describe('sports', () => {
  it('creates a sport with ranking rule, stats and registration fields', async () => {
    const res = await createSport();
    expect(res.statusCode).toBe(201);
    const detail = await app.inject({ method: 'GET', url: '/api/v1/sports/padel' });
    expect(detail.statusCode).toBe(200);
    const sport = detail.json().data;
    expect(sport.ranking).toMatchObject({ method: 'ELO', parameters: { kFactor: 32 }, minMatches: 5 });
    expect(sport.statDefinitions).toEqual([expect.objectContaining({ key: 'setsWon' })]);
    expect(sport.registrationFields[0]).toMatchObject({ key: 'courtSide', options: ['Left', 'Right'] });
    expect(await prisma.auditLog.count({ where: { action: 'sport.create' } })).toBe(1);
  });

  it('rejects a duplicate slug', async () => {
    await createSport();
    const res = await createSport();
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('SLUG_TAKEN');
  });

  it('hides a disabled sport from the public list but keeps it in admin', async () => {
    const created = (await createSport()).json().data;
    await app.inject({
      method: 'PATCH', url: `/api/v1/admin/sports/${created.id}/status`, headers: asUser(adminCookie), payload: { enabled: false },
    });
    const pub = await app.inject({ method: 'GET', url: '/api/v1/sports' });
    expect(pub.json().data).toHaveLength(0);
    expect((await app.inject({ method: 'GET', url: '/api/v1/sports/padel' })).statusCode).toBe(404);
    const admin = await app.inject({ method: 'GET', url: '/api/v1/admin/sports', headers: { cookie: adminCookie } });
    expect(admin.json().data[0]).toMatchObject({ slug: 'padel', enabled: false });
  });

  it('updates a sport and replaces its stat definitions', async () => {
    const created = (await createSport()).json().data;
    const res = await app.inject({
      method: 'PUT', url: `/api/v1/admin/sports/${created.id}`, headers: asUser(adminCookie),
      payload: { ...padel, name: 'Padel Tennis', statDefinitions: [{ key: 'gamesWon', label: 'Games won' }] },
    });
    expect(res.statusCode).toBe(200);
    const sport = (await app.inject({ method: 'GET', url: '/api/v1/sports/padel' })).json().data;
    expect(sport.name).toBe('Padel Tennis');
    expect(sport.statDefinitions.map((s: { key: string }) => s.key)).toEqual(['gamesWon']);
  });

  it('keeps the stored scoring and match events when an update leaves them out', async () => {
    const created = (await createSport({ ...padel, eventTypes: [{ key: 'set', label: 'Set' }] })).json().data;
    const { scoringSchema: _s, ...withoutScoring } = padel;
    const res = await app.inject({
      method: 'PUT', url: `/api/v1/admin/sports/${created.id}`, headers: asUser(adminCookie),
      payload: { ...withoutScoring, name: 'Padel Pro' },
    });
    expect(res.statusCode).toBe(200);
    const sport = (await app.inject({ method: 'GET', url: `/api/v1/admin/sports/${created.id}`, headers: { cookie: adminCookie } })).json().data;
    expect(sport).toMatchObject({ name: 'Padel Pro', scoringSchema: { unit: 'sets', bestOf: 3 }, eventTypes: [{ key: 'set', label: 'Set' }] });
  });

  it('saves match event types and registration fields', async () => {
    const created = (await createSport()).json().data;
    const eventTypes = [{ key: 'set', label: 'Set' }, { key: 'golden_point', label: 'Golden point' }];
    const registrationFields = [
      { key: 'hand', label: 'Playing hand', type: 'SELECT', options: ['Left', 'Right'], required: true },
      { key: 'club', label: 'Home club', type: 'TEXT', options: [], required: false },
    ];
    const res = await app.inject({
      method: 'PUT', url: `/api/v1/admin/sports/${created.id}`, headers: asUser(adminCookie),
      payload: { ...padel, eventTypes, registrationFields },
    });
    expect(res.statusCode).toBe(200);
    const sport = (await app.inject({ method: 'GET', url: `/api/v1/admin/sports/${created.id}`, headers: { cookie: adminCookie } })).json().data;
    expect(sport.eventTypes).toEqual(eventTypes);
    expect(sport.registrationFields).toEqual(registrationFields);
  });

  it('rejects repeated keys and choice fields without enough options', async () => {
    const twice = await createSport({ ...padel, eventTypes: [{ key: 'set', label: 'Set' }, { key: 'set', label: 'Set again' }] });
    expect(twice.statusCode).toBe(400);
    expect(twice.json().error.code).toBe('VALIDATION_ERROR');
    const oneOption = await createSport({
      ...padel,
      registrationFields: [{ key: 'side', label: 'Court side', type: 'SELECT', options: ['Left'] }],
    });
    expect(oneOption.statusCode).toBe(400);
  });

  it('removes a sport softly so history stays intact', async () => {
    const created = (await createSport()).json().data;
    const del = await app.inject({ method: 'DELETE', url: `/api/v1/admin/sports/${created.id}`, headers: asUser(adminCookie) });
    expect(del.statusCode).toBe(200);
    expect(await prisma.sport.count()).toBe(1);
    const admin = await app.inject({ method: 'GET', url: '/api/v1/admin/sports', headers: { cookie: adminCookie } });
    expect(admin.json().data).toHaveLength(0);
  });
});

describe('locations', () => {
  it('lists enabled countries and their cities publicly', async () => {
    const { country } = await createLocation();
    const countries = await app.inject({ method: 'GET', url: '/api/v1/countries' });
    expect(countries.json().data).toEqual([expect.objectContaining({ code: 'IQ' })]);
    const cities = await app.inject({ method: 'GET', url: `/api/v1/cities?countryId=${country.id}` });
    expect(cities.json().data).toEqual([expect.objectContaining({ slug: 'duhok' })]);
  });

  it('creates a city under a country', async () => {
    const { country } = await createLocation();
    const res = await app.inject({
      method: 'POST', url: '/api/v1/admin/cities', headers: asUser(adminCookie),
      payload: { name: 'Zakho', slug: 'zakho', countryId: country.id },
    });
    expect(res.statusCode).toBe(201);
  });

  it('refuses to delete a city that players live in', async () => {
    const { city } = await createLocation();
    const user = await createUser();
    await prisma.userProfile.update({ where: { userId: user.id }, data: { cityId: city.id } });
    const res = await app.inject({ method: 'DELETE', url: `/api/v1/admin/cities/${city.id}`, headers: asUser(adminCookie) });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('IN_USE');
  });

  it('deletes an unused city', async () => {
    const { country } = await createLocation();
    const city = await prisma.city.create({ data: { name: 'Halabja', slug: 'halabja', countryId: country.id } });
    const res = await app.inject({ method: 'DELETE', url: `/api/v1/admin/cities/${city.id}`, headers: asUser(adminCookie) });
    expect(res.statusCode).toBe(200);
  });
});

describe('settings and feature flags', () => {
  it('serves public settings with defaults when nothing is stored', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/settings/public' });
    expect(res.statusCode).toBe(200);
    const s = res.json().data;
    expect(s.branding).toMatchObject({ name: 'RIVALA', slogan: 'Two Rivals. One Arena.' });
    expect(s.flags['module.rankings']).toBe(false);
    expect(s.maintenance.enabled).toBe(false);
  });

  it('updates a setting with validation and reflects it publicly', async () => {
    const bad = await app.inject({
      method: 'PUT', url: '/api/v1/admin/settings/contact', headers: asUser(adminCookie), payload: { value: { email: 'not-an-email' } },
    });
    expect(bad.statusCode).toBe(400);
    const good = await app.inject({
      method: 'PUT', url: '/api/v1/admin/settings/contact', headers: asUser(adminCookie),
      payload: { value: { email: 'hello@rivala.app', phone: '+9647500000000', address: 'Duhok' } },
    });
    expect(good.statusCode).toBe(200);
    const pub = await app.inject({ method: 'GET', url: '/api/v1/settings/public' });
    expect(pub.json().data.contact.email).toBe('hello@rivala.app');
  });

  it('rejects an unknown setting key', async () => {
    const res = await app.inject({
      method: 'PUT', url: '/api/v1/admin/settings/rocket', headers: asUser(adminCookie), payload: { value: 1 },
    });
    expect(res.statusCode).toBe(404);
  });

  it('toggles a feature flag and the public settings change immediately', async () => {
    const res = await app.inject({
      method: 'PATCH', url: '/api/v1/admin/feature-flags/module.rankings', headers: asUser(adminCookie), payload: { enabled: true },
    });
    expect(res.statusCode).toBe(200);
    const pub = await app.inject({ method: 'GET', url: '/api/v1/settings/public' });
    expect(pub.json().data.flags['module.rankings']).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: 'flag.update' } })).toBe(1);
  });
});
