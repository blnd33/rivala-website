import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { canSubscribe } from '../src/modules/realtime/channels';
import { hub } from '../src/modules/realtime/hub';
import { MAX_SUBSCRIPTIONS } from '../src/modules/realtime/routes';
import { ORIGIN, createTestApp, createUser, login, resetDb } from './helpers';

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

type Msg = Record<string, unknown>;
/** The parts of the test client socket these tests use. */
type TestSocket = {
  on(event: 'message', cb: (raw: Buffer) => void): void;
  on(event: 'close', cb: (code: number) => void): void;
};

// injectWS builds a request without a network socket; the rate limiter needs a client address.
const FAKE_CLIENT = { socket: { remoteAddress: '127.0.0.1' } } as object;

/** Opens a socket and buffers every message from the welcome onwards, plus its close code. */
async function open(headers: Record<string, string> = {}) {
  const inbox: Msg[] = [];
  const waiters: ((m: Msg) => void)[] = [];
  let resolveClose: (code: number) => void = () => undefined;
  const closed = new Promise<number>((r) => (resolveClose = r));
  const ws = await app.injectWS('/api/v1/ws', { ...FAKE_CLIENT, headers: { origin: ORIGIN, ...headers } }, {
    onInit: (socket: TestSocket) => {
      socket.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as Msg;
        const waiter = waiters.shift();
        if (waiter) waiter(msg);
        else inbox.push(msg);
      });
      socket.on('close', (code) => resolveClose(code));
    },
  });
  const next = () => new Promise<Msg>((resolve) => (inbox.length ? resolve(inbox.shift()!) : waiters.push(resolve)));
  const send = (msg: object) => ws.send(JSON.stringify(msg));
  return { ws, next, send, closed };
}

describe('live updates channel rules', () => {
  const user = { id: 'u1', permissions: new Set<string>() };
  const admin = { id: 'a1', permissions: new Set(['admin.access']) };

  it('lets everyone follow public channels', () => {
    expect(canSubscribe('match:abc', null)).toEqual({ ok: true });
    expect(canSubscribe('tournament:abc', user)).toEqual({ ok: true });
  });

  it('keeps a user channel to that user only', () => {
    expect(canSubscribe('user:u1', null)).toEqual({ ok: false, code: 'UNAUTHENTICATED' });
    expect(canSubscribe('user:u2', user)).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(canSubscribe('user:u1', user)).toEqual({ ok: true });
  });

  it('requires admin access for admin channels', () => {
    expect(canSubscribe('admin:dashboard', user)).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(canSubscribe('admin:dashboard', admin)).toEqual({ ok: true });
  });

  it('refuses unknown kinds and malformed names', () => {
    expect(canSubscribe('secret:x', admin)).toEqual({ ok: false, code: 'INVALID_CHANNEL' });
    expect(canSubscribe('match:', null)).toEqual({ ok: false, code: 'INVALID_CHANNEL' });
    expect(canSubscribe('match:a b', null)).toEqual({ ok: false, code: 'INVALID_CHANNEL' });
  });
});

describe('live updates socket', () => {
  it('welcomes a guest and delivers public events', async () => {
    const c = await open();
    expect(await c.next()).toEqual({ type: 'welcome', user: null });
    c.send({ type: 'subscribe', channel: 'match:m1' });
    expect(await c.next()).toEqual({ type: 'subscribed', channel: 'match:m1' });
    hub.publish('match:m1', { home: 2, away: 1 });
    expect(await c.next()).toEqual({ type: 'event', channel: 'match:m1', payload: { home: 2, away: 1 } });
    c.ws.terminate();
  });

  it('refuses a guest on a private channel', async () => {
    const c = await open();
    await c.next();
    c.send({ type: 'subscribe', channel: 'user:someone' });
    expect(await c.next()).toEqual({ type: 'error', code: 'UNAUTHENTICATED', channel: 'user:someone' });
    c.ws.terminate();
  });

  it('identifies a signed-in user from the session cookie and allows only their own channel', async () => {
    const u = await createUser();
    const cookie = await login(app, u.email);
    const c = await open({ cookie });
    expect(await c.next()).toEqual({ type: 'welcome', user: { id: u.id } });
    c.send({ type: 'subscribe', channel: `user:${u.id}` });
    expect(await c.next()).toEqual({ type: 'subscribed', channel: `user:${u.id}` });
    c.send({ type: 'subscribe', channel: 'user:00000000-0000-0000-0000-000000000000' });
    expect(await c.next()).toMatchObject({ type: 'error', code: 'FORBIDDEN' });
    c.ws.terminate();
  });

  it('accepts a bearer token from a native app without an Origin', async () => {
    const u = await createUser();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'x-rivala-client': 'mobile', 'x-rivala-csrf': '1' },
      payload: { identifier: u.email, password: 'correct-horse-battery' },
    });
    const token = res.json().data.token as string;
    const inbox: Msg[] = [];
    const ws = await app.injectWS('/api/v1/ws', { ...FAKE_CLIENT, headers: { authorization: `Bearer ${token}` } }, {
      onInit: (s: TestSocket) => s.on('message', (raw) => inbox.push(JSON.parse(raw.toString()))),
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(inbox[0]).toEqual({ type: 'welcome', user: { id: u.id } });
    ws.terminate();
  });

  it('refuses the handshake from another site', async () => {
    await expect(app.injectWS('/api/v1/ws', { ...FAKE_CLIENT, headers: { origin: 'https://evil.example' } })).rejects.toThrow('403');
  });

  it('refuses the handshake with an expired or revoked session instead of downgrading to guest', async () => {
    await expect(app.injectWS('/api/v1/ws', { ...FAKE_CLIENT, headers: { origin: ORIGIN, cookie: 'rivala_session=nope' } })).rejects.toThrow('401');
  });

  it('refuses the handshake for a suspended account', async () => {
    const u = await createUser();
    const cookie = await login(app, u.email);
    await prisma.user.update({ where: { id: u.id }, data: { status: 'SUSPENDED' } });
    await expect(app.injectWS('/api/v1/ws', { ...FAKE_CLIENT, headers: { origin: ORIGIN, cookie } })).rejects.toThrow('401');
  });

  it('closes a signed-in socket that joins a private channel after its session was revoked', async () => {
    const u = await createUser();
    const cookie = await login(app, u.email);
    const c = await open({ cookie });
    await c.next();
    await prisma.session.deleteMany({ where: { userId: u.id } });
    c.send({ type: 'subscribe', channel: `user:${u.id}` });
    expect(await c.closed).toBe(4401);
  });

  it('caps subscriptions per connection', async () => {
    const c = await open();
    await c.next();
    for (let i = 0; i < MAX_SUBSCRIPTIONS; i++) {
      c.send({ type: 'subscribe', channel: `match:m${i}` });
      await c.next();
    }
    c.send({ type: 'subscribe', channel: 'match:one-too-many' });
    expect(await c.next()).toMatchObject({ type: 'error', code: 'TOO_MANY_SUBSCRIPTIONS' });
    c.ws.terminate();
  });

  it('answers ping and rejects malformed messages', async () => {
    const c = await open();
    await c.next();
    c.send({ type: 'ping' });
    expect(await c.next()).toEqual({ type: 'pong' });
    c.ws.send('not json');
    expect(await c.next()).toEqual({ type: 'error', code: 'BAD_MESSAGE' });
    c.ws.terminate();
  });
});
