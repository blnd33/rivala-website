import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { mailer } from '../src/adapters/mailer';
import { invalidateSettings } from '../src/modules/settings/service';
import { ORIGIN, TEST_PASSWORD, asUser, createLocation, createTestApp, createUser, login, resetDb } from './helpers';

let app: FastifyInstance;
let location: Awaited<ReturnType<typeof createLocation>>;

const csrf = { origin: ORIGIN, 'x-rivala-csrf': '1' };

function registration(overrides: Record<string, unknown> = {}) {
  return {
    fullName: 'Blnd Ahmed',
    username: 'blnd',
    email: 'blnd@mail.com',
    phone: '+9647501234567',
    password: 'super-secret-1',
    dateOfBirth: '2000-04-12',
    countryId: location.country.id,
    cityId: location.city.id,
    locale: 'en',
    ...overrides,
  };
}

async function register(payload: Record<string, unknown>) {
  return app.inject({ method: 'POST', url: '/api/v1/auth/register', headers: csrf, payload });
}

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await resetDb();
  location = await createLocation();
  mailer.outbox.length = 0;
});
afterAll(async () => {
  await app.close();
});

describe('registration', () => {
  it('registers, returns a Rivala ID and sets the session cookie', async () => {
    const res = await register(registration());
    expect(res.statusCode).toBe(201);
    expect(res.json().data.rivalaId).toMatch(/^RVL-\d{6}$/);
    expect(res.json().data.roles).toEqual(['player']);
    const cookie = res.cookies.find((c) => c.name === 'rivala_session');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Lax');
  });

  it('gives the next registration the next sequential Rivala ID', async () => {
    const a = await register(registration());
    const b = await register(registration({ username: 'rival2', email: 'r2@mail.com', phone: '+9647501234568' }));
    const n = (id: string) => Number(id.slice(4));
    expect(n(b.json().data.rivalaId)).toBe(n(a.json().data.rivalaId) + 1);
  });

  it('rejects a duplicate email regardless of case', async () => {
    await register(registration());
    const res = await register(registration({ username: 'other', phone: '+9647509999999', email: 'Blnd@Mail.com' }));
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('EMAIL_TAKEN');
  });

  it('rejects a username that differs only by case', async () => {
    await register(registration());
    const res = await register(registration({ username: 'BLND', email: 'x@mail.com', phone: '+9647509999999' }));
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('USERNAME_TAKEN');
  });

  it('rejects a duplicate phone number', async () => {
    await register(registration());
    const res = await register(registration({ username: 'other', email: 'x@mail.com' }));
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('PHONE_TAKEN');
  });

  it('rejects a city that is not in the chosen country', async () => {
    const other = await prisma.country.create({ data: { name: 'Turkey', code: 'TR' } });
    const res = await register(registration({ countryId: other.id }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_CITY');
  });
});

describe('login and sessions', () => {
  it('logs in by email and by phone', async () => {
    const user = await createUser();
    await expect(login(app, user.email)).resolves.toContain('rivala_session=');
    await expect(login(app, user.phone!)).resolves.toContain('rivala_session=');
  });

  it('gives the same error for a wrong password and an unknown account', async () => {
    const user = await createUser();
    const wrong = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: csrf,
      payload: { identifier: user.email, password: 'nope-nope-nope' },
    });
    const unknown = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: csrf,
      payload: { identifier: 'ghost@mail.com', password: TEST_PASSWORD },
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
    expect(wrong.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('returns the current user with roles and permissions from /auth/me', async () => {
    const user = await createUser({ roles: ['news_editor'] });
    const cookie = await login(app, user.email);
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const me = res.json().data;
    expect(me.username).toBe(user.username);
    expect(me.roles).toEqual(['news_editor']);
    expect(me.permissions).toEqual(expect.arrayContaining(['admin.access', 'news.write']));
    expect(me).not.toHaveProperty('passwordHash');
  });

  it('rejects /auth/me without a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHENTICATED');
  });

  it('cuts off a suspended user who still holds a valid session', async () => {
    const user = await createUser();
    const cookie = await login(app, user.email);
    await prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('ACCOUNT_SUSPENDED');
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it('refuses to log in a suspended user', async () => {
    const user = await createUser({ status: 'SUSPENDED' });
    const res = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: csrf,
      payload: { identifier: user.email, password: TEST_PASSWORD },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('logs out and the old cookie stops working', async () => {
    const user = await createUser();
    const cookie = await login(app, user.email);
    const out = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: asUser(cookie) });
    expect(out.statusCode).toBe(200);
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(res.statusCode).toBe(401);
  });

  it('lists sessions and revokes another one', async () => {
    const user = await createUser();
    const first = await login(app, user.email);
    const second = await login(app, user.email);
    const list = await app.inject({ method: 'GET', url: '/api/v1/auth/sessions', headers: { cookie: second } });
    const sessions = list.json().data as { id: string; current: boolean }[];
    expect(sessions).toHaveLength(2);
    const other = sessions.find((s) => !s.current)!;
    const del = await app.inject({ method: 'DELETE', url: `/api/v1/auth/sessions/${other.id}`, headers: asUser(second) });
    expect(del.statusCode).toBe(200);
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: first } });
    expect(res.statusCode).toBe(401);
  });

  it('returns a bearer token only to mobile clients and accepts it', async () => {
    const user = await createUser();
    const web = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: csrf,
      payload: { identifier: user.email, password: TEST_PASSWORD },
    });
    expect(web.json().data).not.toHaveProperty('token');
    const mobile = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: { 'x-rivala-client': 'mobile', 'x-rivala-csrf': '1' },
      payload: { identifier: user.email, password: TEST_PASSWORD },
    });
    const token = mobile.json().data.token as string;
    expect(token.length).toBeGreaterThan(30);
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}` } });
    expect(me.statusCode).toBe(200);
  });
});

describe('csrf', () => {
  it('rejects a cookie-authenticated POST without the CSRF header', async () => {
    const user = await createUser();
    const cookie = await login(app, user.email);
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { cookie, origin: ORIGIN } });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('CSRF');
  });

  it('rejects a cookie-authenticated POST from a foreign origin', async () => {
    const user = await createUser();
    const cookie = await login(app, user.email);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/auth/logout',
      headers: { cookie, origin: 'https://evil.example', 'x-rivala-csrf': '1' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('CSRF');
  });

  it('allows a bearer-authenticated POST without the CSRF header', async () => {
    const user = await createUser();
    const mobile = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: { 'x-rivala-client': 'mobile', 'x-rivala-csrf': '1' },
      payload: { identifier: user.email, password: TEST_PASSWORD },
    });
    const token = mobile.json().data.token as string;
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
  });
});

describe('password reset', () => {
  it('always answers forgot-password with 200', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/v1/auth/password/forgot', headers: csrf, payload: { email: 'nobody@mail.com' },
    });
    expect(res.statusCode).toBe(200);
    expect(mailer.outbox).toHaveLength(0);
  });

  it('resets the password with an emailed token and signs out every session', async () => {
    const user = await createUser();
    const cookie = await login(app, user.email);
    await app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: csrf, payload: { email: user.email } });
    expect(mailer.outbox).toHaveLength(1);
    const token = new URL(mailer.outbox[0].link!).searchParams.get('token')!;

    const reset = await app.inject({
      method: 'POST', url: '/api/v1/auth/password/reset', headers: csrf,
      payload: { token, password: 'brand-new-password' },
    });
    expect(reset.statusCode).toBe(200);
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(401);
    await expect(login(app, user.email, 'brand-new-password')).resolves.toContain('rivala_session=');

    const reuse = await app.inject({
      method: 'POST', url: '/api/v1/auth/password/reset', headers: csrf,
      payload: { token, password: 'another-password-1' },
    });
    expect(reuse.statusCode).toBe(400);
    expect(reuse.json().error.code).toBe('INVALID_TOKEN');
  });

  it('rejects an expired reset token', async () => {
    const user = await createUser();
    await app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', headers: csrf, payload: { email: user.email } });
    const token = new URL(mailer.outbox[0].link!).searchParams.get('token')!;
    await prisma.passwordResetToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await app.inject({
      method: 'POST', url: '/api/v1/auth/password/reset', headers: csrf,
      payload: { token, password: 'brand-new-password' },
    });
    expect(res.json().error.code).toBe('INVALID_TOKEN');
  });
});

describe('registration settings', () => {
  async function setRegistration(value: { open: boolean; minAge: number }) {
    await prisma.platformSetting.upsert({ where: { key: 'registration' }, update: { value }, create: { key: 'registration', value } });
    invalidateSettings();
  }

  it('refuses sign-ups while registration is closed', async () => {
    await setRegistration({ open: false, minAge: 13 });
    const res = await register(registration());
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('REGISTRATION_CLOSED');
    expect(await prisma.user.count()).toBe(0);
  });

  it('refuses people younger than the minimum age', async () => {
    await setRegistration({ open: true, minAge: 18 });
    const tenYearsAgo = new Date(Date.now() - 10 * 365.25 * 86400000).toISOString().slice(0, 10);
    const res = await register(registration({ dateOfBirth: tenYearsAgo }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('TOO_YOUNG');
    expect(res.json().error.details).toHaveProperty('dateOfBirth');
  });

  it('accepts someone who turns the minimum age today', async () => {
    await setRegistration({ open: true, minAge: 18 });
    const d = new Date();
    const birthday = `${d.getFullYear() - 18}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const res = await register(registration({ dateOfBirth: birthday }));
    expect(res.statusCode).toBe(201);
  });
});
