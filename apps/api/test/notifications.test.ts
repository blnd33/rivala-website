import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { mailer } from '../src/adapters/mailer';
import { hub } from '../src/modules/realtime/hub';
import { ORIGIN, asUser, createLocation, createTestApp, createUser, login, resetDb } from './helpers';

let app: FastifyInstance;
const csrf = { origin: ORIGIN, 'x-rivala-csrf': '1' };

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await resetDb();
  mailer.outbox.length = 0;
});
afterAll(async () => {
  await app.close();
});

const list = (cookie: string) => app.inject({ method: 'GET', url: '/api/v1/notifications', headers: { cookie } });

async function superAdminCookie() {
  const admin = await createUser({ roles: ['super_admin'], username: 'boss' });
  return login(app, admin.username);
}

describe('notifications inbox', () => {
  it('welcomes a new player with their Rivala ID', async () => {
    const { country, city } = await createLocation();
    const res = await app.inject({
      method: 'POST', url: '/api/v1/auth/register', headers: csrf,
      payload: {
        fullName: 'Blnd Ahmed', username: 'blnd', email: 'blnd@mail.com', phone: '+9647501234567', password: 'super-secret-1',
        dateOfBirth: '2000-04-12', countryId: country.id, cityId: city.id, locale: 'en',
      },
    });
    const cookie = `rivala_session=${res.cookies.find((c) => c.name === 'rivala_session')!.value}`;
    const body = (await list(cookie)).json();
    expect(body.meta).toMatchObject({ total: 1, unread: 1 });
    expect(body.data[0]).toMatchObject({
      type: 'account.welcome',
      data: { rivalaId: res.json().data.rivalaId },
      readAt: null,
      link: '/account',
    });
  });

  it('needs a signed-in user', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/notifications' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/v1/notifications/unread-count' })).statusCode).toBe(401);
  });

  it('marks one or all notifications as read, and only the owner can', async () => {
    const u = await createUser();
    const other = await createUser();
    for (const title of ['a', 'b']) {
      await prisma.notification.create({ data: { userId: u.id, type: 'account.restored', title, body: title } });
    }
    const cookie = await login(app, u.email);
    const otherCookie = await login(app, other.email);
    const [first] = (await list(cookie)).json().data;

    const stranger = await app.inject({ method: 'POST', url: `/api/v1/notifications/${first.id}/read`, headers: asUser(otherCookie) });
    expect(stranger.statusCode).toBe(404);

    const one = await app.inject({ method: 'POST', url: `/api/v1/notifications/${first.id}/read`, headers: asUser(cookie) });
    expect(one.json().data).toEqual({ unread: 1 });
    // Reading it again is harmless.
    expect((await app.inject({ method: 'POST', url: `/api/v1/notifications/${first.id}/read`, headers: asUser(cookie) })).statusCode).toBe(200);

    const all = await app.inject({ method: 'POST', url: '/api/v1/notifications/read-all', headers: asUser(cookie) });
    expect(all.json().data).toEqual({ unread: 0 });
    expect((await app.inject({ method: 'GET', url: '/api/v1/notifications/unread-count', headers: { cookie } })).json().data).toEqual({ unread: 0 });
  });
});

describe('account events', () => {
  it('tells a user when an administrator changes their roles, and not when nothing changed', async () => {
    const u = await createUser();
    const admin = await superAdminCookie();
    const set = (roles: string[]) =>
      app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${u.id}/roles`, headers: asUser(admin), payload: { roles } });

    expect((await set(['player'])).statusCode).toBe(200);
    expect(await prisma.notification.count({ where: { userId: u.id } })).toBe(0);

    const published: unknown[] = [];
    const listener = { readyState: 1, send: (m: string) => published.push(JSON.parse(m)) };
    hub.subscribe(`user:${u.id}`, listener);
    expect((await set(['player', 'referee'])).statusCode).toBe(200);
    hub.drop(listener);

    const n = await prisma.notification.findFirstOrThrow({ where: { userId: u.id } });
    expect(n).toMatchObject({ type: 'account.roles_changed', data: { roles: 'Player, Referee' } });
    expect(published).toEqual([{ type: 'event', channel: `user:${u.id}`, payload: { kind: 'notifications', unread: 1 } }]);
  });

  it('tells a user their account was restored', async () => {
    const u = await createUser({ status: 'SUSPENDED' });
    const admin = await superAdminCookie();
    await app.inject({ method: 'POST', url: `/api/v1/admin/users/${u.id}/restore`, headers: asUser(admin) });
    expect(await prisma.notification.findFirst({ where: { userId: u.id } })).toMatchObject({ type: 'account.restored' });
  });

  it('records a password change made through a reset link', async () => {
    const u = await createUser();
    await app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: csrf, payload: { email: u.email } });
    const token = new URL(mailer.outbox[0].link!).searchParams.get('token')!;
    const res = await app.inject({
      method: 'POST', url: '/api/v1/auth/password/reset', headers: csrf, payload: { token, password: 'a-brand-new-password' },
    });
    expect(res.statusCode).toBe(200);
    expect(await prisma.notification.findFirst({ where: { userId: u.id } })).toMatchObject({ type: 'account.password_changed' });
  });
});
