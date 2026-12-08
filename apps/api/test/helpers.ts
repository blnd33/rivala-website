import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { prisma } from '../src/db';
import { hashPassword } from '../src/modules/auth/passwords';
import { syncRolesAndPermissions } from '../src/modules/roles/service';
import { invalidateSettings } from '../src/modules/settings/service';
import { invalidateHomeCache } from '../src/modules/home/service';

export const ORIGIN = 'http://localhost:3000';
export const TEST_PASSWORD = 'correct-horse-battery';

let app: FastifyInstance | null = null;

export async function createTestApp(): Promise<FastifyInstance> {
  if (!app) {
    app = await buildApp({ logger: false });
    await app.ready();
  }
  return app;
}

/** Empties every table (except migrations) and restores roles/permissions. */
export async function resetDb(): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE rivala_id_seq RESTART WITH 1`);
  await syncRolesAndPermissions(prisma);
  invalidateSettings();
  invalidateHomeCache();
}

export async function createLocation() {
  const country = await prisma.country.upsert({
    where: { code: 'IQ' },
    update: {},
    create: { name: 'Iraq', code: 'IQ' },
  });
  const city = await prisma.city.upsert({
    where: { slug: 'duhok' },
    update: {},
    create: { name: 'Duhok', slug: 'duhok', countryId: country.id },
  });
  return { country, city };
}

let counter = 0;

export async function createUser(opts: { roles?: string[]; username?: string; status?: 'ACTIVE' | 'SUSPENDED' } = {}) {
  counter += 1;
  const username = opts.username ?? `user${counter}_${Date.now() % 100000}`;
  const roles = opts.roles ?? ['player'];
  const user = await prisma.user.create({
    data: {
      email: `${username}@example.com`,
      phone: `+96475000${String(counter).padStart(5, '0')}`,
      username,
      passwordHash: await hashPassword(TEST_PASSWORD),
      status: opts.status ?? 'ACTIVE',
      profile: { create: { fullName: `Test ${username}` } },
      player: { create: {} },
      roles: { create: await Promise.all(roles.map(async (key) => ({ role: { connect: { key } } }))) },
    },
  });
  return user;
}

/** Logs in through the API and returns the Cookie header value. */
export async function login(a: FastifyInstance, identifier: string, password = TEST_PASSWORD): Promise<string> {
  const res = await a.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: ORIGIN, 'x-rivala-csrf': '1' },
    payload: { identifier, password },
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  const cookie = res.cookies.find((c) => c.name === 'rivala_session');
  if (!cookie) throw new Error('no session cookie');
  return `rivala_session=${cookie.value}`;
}

/** Headers for a cookie-authenticated, CSRF-valid request. */
export function asUser(cookie: string) {
  return { cookie, origin: ORIGIN, 'x-rivala-csrf': '1' };
}
