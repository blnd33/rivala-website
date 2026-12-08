import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { asUser, createTestApp, createUser, login, resetDb } from './helpers';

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

const ADMIN_ROUTES: [string, string][] = [
  ['GET', '/api/v1/admin/users'],
  ['GET', '/api/v1/admin/users/export.csv'],
  ['POST', '/api/v1/admin/users/bulk-suspend'],
  ['GET', '/api/v1/admin/roles'],
  ['POST', '/api/v1/admin/roles'],
  ['GET', '/api/v1/admin/permissions'],
  ['GET', '/api/v1/admin/audit-logs'],
  ['GET', '/api/v1/admin/dashboard'],
  ['GET', '/api/v1/admin/sports'],
  ['POST', '/api/v1/admin/sports'],
  ['GET', '/api/v1/admin/countries'],
  ['POST', '/api/v1/admin/cities'],
  ['GET', '/api/v1/admin/settings'],
  ['GET', '/api/v1/admin/feature-flags'],
];

describe('admin authorization', () => {
  it.each(ADMIN_ROUTES)('rejects a player on %s %s with 403', async (method, url) => {
    const player = await createUser({ roles: ['player'] });
    const cookie = await login(app, player.email);
    const res = await app.inject({ method: method as 'GET', url, headers: asUser(cookie), payload: method === 'GET' ? undefined : {} });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
  });

  it.each(ADMIN_ROUTES)('rejects an anonymous visitor on %s %s with 401', async (method, url) => {
    const res = await app.inject({
      method: method as 'GET', url, headers: { 'x-rivala-csrf': '1' }, payload: method === 'GET' ? undefined : {},
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('users admin', () => {
  it('lists users with search and pagination for an admin', async () => {
    const admin = await createUser({ roles: ['admin'] });
    await createUser({ username: 'zakho_striker' });
    await createUser({ username: 'erbil_keeper' });
    const cookie = await login(app, admin.email);
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/users?q=zakho&pageSize=10', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta).toEqual({ page: 1, pageSize: 10, total: 1 });
    expect(body.data[0].username).toBe('zakho_striker');
    expect(body.data[0].rivalaId).toMatch(/^RVL-/);
    expect(body.data[0]).not.toHaveProperty('passwordHash');
  });

  it('suspends a user, ends their sessions and writes an audit entry', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const target = await createUser();
    const targetCookie = await login(app, target.email);
    const cookie = await login(app, admin.email);

    const res = await app.inject({
      method: 'POST', url: `/api/v1/admin/users/${target.id}/suspend`, headers: asUser(cookie), payload: { reason: 'Match fixing' },
    });
    expect(res.statusCode).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: target.id } }))!.status).toBe('SUSPENDED');
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: targetCookie } });
    expect(me.statusCode).toBe(401);

    const log = await prisma.auditLog.findFirst({ where: { action: 'user.suspend', entityId: target.id } });
    expect(log?.actorId).toBe(admin.id);
    expect(log?.before).toMatchObject({ status: 'ACTIVE' });
    expect(log?.after).toMatchObject({ status: 'SUSPENDED', reason: 'Match fixing' });
  });

  it('restores a suspended user', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const target = await createUser({ status: 'SUSPENDED' });
    const cookie = await login(app, admin.email);
    const res = await app.inject({ method: 'POST', url: `/api/v1/admin/users/${target.id}/restore`, headers: asUser(cookie) });
    expect(res.statusCode).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: target.id } }))!.status).toBe('ACTIVE');
  });

  it('suspends users in bulk', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const a = await createUser();
    const b = await createUser();
    const cookie = await login(app, admin.email);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/admin/users/bulk-suspend', headers: asUser(cookie), payload: { ids: [a.id, b.id] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.suspended).toBe(2);
    expect(await prisma.user.count({ where: { status: 'SUSPENDED' } })).toBe(2);
  });

  it('will not suspend the last active super administrator', async () => {
    const superAdmin = await createUser({ roles: ['super_admin'] });
    const cookie = await login(app, superAdmin.email);
    const res = await app.inject({ method: 'POST', url: `/api/v1/admin/users/${superAdmin.id}/suspend`, headers: asUser(cookie), payload: {} });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('LAST_SUPER_ADMIN');
  });

  it('will not remove the super administrator role from the last holder', async () => {
    const superAdmin = await createUser({ roles: ['super_admin'] });
    const cookie = await login(app, superAdmin.email);
    const res = await app.inject({
      method: 'PATCH', url: `/api/v1/admin/users/${superAdmin.id}/roles`, headers: asUser(cookie), payload: { roles: ['admin'] },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('LAST_SUPER_ADMIN');
  });

  it('only a super administrator can grant the super administrator role', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const target = await createUser();
    const cookie = await login(app, admin.email);
    const res = await app.inject({
      method: 'PATCH', url: `/api/v1/admin/users/${target.id}/roles`, headers: asUser(cookie), payload: { roles: ['super_admin'] },
    });
    expect(res.statusCode).toBe(403);
  });

  it('assigns roles and the new permissions apply on the next request', async () => {
    const superAdmin = await createUser({ roles: ['super_admin'] });
    const target = await createUser();
    const targetCookie = await login(app, target.email);
    const cookie = await login(app, superAdmin.email);
    const before = await app.inject({ method: 'GET', url: '/api/v1/admin/users', headers: { cookie: targetCookie } });
    expect(before.statusCode).toBe(403);
    const res = await app.inject({
      method: 'PATCH', url: `/api/v1/admin/users/${target.id}/roles`, headers: asUser(cookie), payload: { roles: ['player', 'admin'] },
    });
    expect(res.statusCode).toBe(200);
    const after = await app.inject({ method: 'GET', url: '/api/v1/admin/users', headers: { cookie: targetCookie } });
    expect(after.statusCode).toBe(200);
  });

  it('exports users as CSV with the documented header', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const cookie = await login(app, admin.email);
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/users/export.csv', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.body.split('\n')[0]).toBe('rivalaId,username,email,status,roles,createdAt');
  });
});

describe('roles admin', () => {
  it('creates a custom role whose permissions grant access', async () => {
    const superAdmin = await createUser({ roles: ['super_admin'] });
    const target = await createUser();
    const cookie = await login(app, superAdmin.email);
    const created = await app.inject({
      method: 'POST', url: '/api/v1/admin/roles', headers: asUser(cookie),
      payload: { key: 'support_agent', name: 'Support Agent', permissions: ['admin.access', 'users.read'] },
    });
    expect(created.statusCode).toBe(201);
    await app.inject({
      method: 'PATCH', url: `/api/v1/admin/users/${target.id}/roles`, headers: asUser(cookie), payload: { roles: ['support_agent'] },
    });
    const targetCookie = await login(app, target.email);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/users', headers: { cookie: targetCookie } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/audit-logs', headers: { cookie: targetCookie } })).statusCode).toBe(403);
  });

  it('rejects unknown permission keys', async () => {
    const superAdmin = await createUser({ roles: ['super_admin'] });
    const cookie = await login(app, superAdmin.email);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/admin/roles', headers: asUser(cookie),
      payload: { key: 'bad_role', name: 'Bad', permissions: ['launch.missiles'] },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('UNKNOWN_PERMISSION');
  });

  it('refuses to delete a default role', async () => {
    const superAdmin = await createUser({ roles: ['super_admin'] });
    const cookie = await login(app, superAdmin.email);
    const referee = await prisma.role.findUnique({ where: { key: 'referee' } });
    const res = await app.inject({ method: 'DELETE', url: `/api/v1/admin/roles/${referee!.id}`, headers: asUser(cookie) });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('SYSTEM_ROLE');
  });

  it('an administrator without roles.manage cannot change roles', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const cookie = await login(app, admin.email);
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/roles', headers: { cookie } });
    expect(res.statusCode).toBe(403);
  });

  it('lets an administrator who can assign roles read the assignable role names, without permissions', async () => {
    const admin = await createUser({ roles: ['admin'] });
    const cookie = await login(app, admin.email);
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/role-options', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const roles = res.json().data as { key: string; name: string; permissions?: unknown }[];
    expect(roles.map((r) => r.key)).toEqual(expect.arrayContaining(['super_admin', 'admin', 'player']));
    expect(roles[0]).not.toHaveProperty('permissions');
  });

  it('hides the assignable role names from users who cannot assign roles', async () => {
    const editor = await createUser({ roles: ['news_editor'] });
    const cookie = await login(app, editor.email);
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/role-options', headers: { cookie } });
    expect(res.statusCode).toBe(403);
  });
});

describe('audit log', () => {
  it('lists audit entries filtered by action', async () => {
    const superAdmin = await createUser({ roles: ['super_admin'] });
    const target = await createUser();
    const cookie = await login(app, superAdmin.email);
    await app.inject({ method: 'POST', url: `/api/v1/admin/users/${target.id}/suspend`, headers: asUser(cookie), payload: {} });
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/audit-logs?action=user.suspend', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json().meta.total).toBe(1);
    expect(res.json().data[0].actor.username).toBe(superAdmin.username);
  });
});
