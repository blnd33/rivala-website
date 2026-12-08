import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createTestApp } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});

describe('api core', () => {
  it('reports health in the success envelope', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ data: { status: 'ok' } });
  });

  it('returns NOT_FOUND in the error envelope for unknown routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
  });

  it('returns VALIDATION_ERROR with field details for invalid input', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: 'http://localhost:3000', 'x-rivala-csrf': '1' },
      payload: { identifier: '', password: '' },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toHaveProperty('identifier');
  });

  it('serves the OpenAPI document', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/docs/json' });
    expect(res.statusCode).toBe(200);
    expect(res.json().info.title).toBe('RIVALA API');
  });
});

describe('writeAudit', () => {
  it('never stores secrets, at any depth', async () => {
    const { prisma } = await import('../src/db');
    const { writeAudit } = await import('../src/lib/audit');
    const row = await prisma.$transaction(async (tx) => {
      await writeAudit(tx, {
        actorId: null, action: 'test.redact', entity: 'Test',
        before: { passwordHash: 'abc', profile: { name: 'Ari', resetToken: 'xyz' } },
        after: [{ apiSecret: 's', ok: 1 }],
      });
      return tx.auditLog.findFirstOrThrow({ where: { action: 'test.redact' }, orderBy: { createdAt: 'desc' } });
    });
    await prisma.auditLog.delete({ where: { id: row.id } });
    expect(row.before).toEqual({ passwordHash: '[redacted]', profile: { name: 'Ari', resetToken: '[redacted]' } });
    expect(row.after).toEqual([{ apiSecret: '[redacted]', ok: 1 }]);
  });
});
