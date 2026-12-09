import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { config } from '../../config';
import { prisma } from '../../db';
import { AppError, unauthenticated } from '../../lib/errors';
import { PUBLIC_CHANNEL_KINDS, canSubscribe } from './channels';
import { hub } from './hub';

/** How often a signed-in connection re-checks that its session is still valid. */
export const SESSION_RECHECK_MS = 5 * 60 * 1000;
export const MAX_SUBSCRIPTIONS = 50;
const MAX_MESSAGE_BYTES = 1024;

/** Close codes in the 4000–4999 application range, mirroring HTTP statuses. */
export const CLOSE_SESSION_ENDED = 4401;

/**
 * Runs before the HTTP upgrade, so a refused handshake gets a normal JSON error response.
 * The session cookie or bearer token was already resolved by the auth plugin.
 */
async function handshake(req: FastifyRequest) {
  // Browsers always send Origin on WebSocket handshakes; refusing foreign ones stops other
  // sites from opening a socket with the visitor's cookie. Native apps send no Origin.
  const origin = req.headers.origin;
  if (origin && !config.webOrigins.includes(origin)) {
    throw new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Live updates are not available from this site.');
  }
  // A token that no longer works is an error rather than a silent downgrade to guest,
  // so clients know to sign in again.
  if (req.authError === 'ACCOUNT_SUSPENDED') throw unauthenticated('ACCOUNT_SUSPENDED', 'This account has been suspended.');
  if (req.authError) throw unauthenticated('SESSION_EXPIRED', 'Your session has ended. Please sign in again.');
}

async function sessionStillValid(sessionId: string) {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { expiresAt: true, user: { select: { status: true, deletedAt: true } } },
  });
  return !!session && session.expiresAt > new Date() && session.user.status === 'ACTIVE' && !session.user.deletedAt;
}

/**
 * WebSocket endpoint for live updates. Clients send {"type":"subscribe","channel":"match:<id>"}
 * and receive {"type":"event","channel":...,"payload":...}. Live scoring publishes here from Phase 3.
 * Guests may follow public channels; private channels need the matching signed-in user.
 */
export const realtimeRoutes: FastifyPluginAsync = async (app) => {
  app.get('/ws', { websocket: true, preValidation: handshake }, (socket, req) => {
    const user = req.user;
    const subscribed = new Set<string>();
    const send = (msg: object) => socket.readyState === 1 && socket.send(JSON.stringify(msg));

    let recheck: NodeJS.Timeout | undefined;
    if (user) {
      recheck = setInterval(async () => {
        if (!(await sessionStillValid(user.sessionId).catch(() => true))) {
          socket.close(CLOSE_SESSION_ENDED, 'Session ended');
        }
      }, SESSION_RECHECK_MS);
      recheck.unref();
    }

    send({ type: 'welcome', user: user ? { id: user.id } : null });

    socket.on('message', async (raw: Buffer) => {
      if (raw.length > MAX_MESSAGE_BYTES) return send({ type: 'error', code: 'MESSAGE_TOO_LARGE' });
      let msg: { type?: unknown; channel?: unknown };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return send({ type: 'error', code: 'BAD_MESSAGE' });
      }
      if (msg.type === 'ping') return send({ type: 'pong' });
      if (typeof msg.channel !== 'string') return send({ type: 'error', code: 'BAD_MESSAGE' });
      const channel = msg.channel;

      if (msg.type === 'unsubscribe') {
        hub.unsubscribe(channel, socket);
        subscribed.delete(channel);
        return send({ type: 'unsubscribed', channel });
      }
      if (msg.type !== 'subscribe') return send({ type: 'error', code: 'BAD_MESSAGE' });

      const decision = canSubscribe(channel, user);
      if (!decision.ok) return send({ type: 'error', code: decision.code, channel });
      // Private channels re-check the session, so a revoked sign-in can't join new ones.
      if (user && !PUBLIC_CHANNEL_KINDS.has(channel.split(':')[0]) && !(await sessionStillValid(user.sessionId))) {
        socket.close(CLOSE_SESSION_ENDED, 'Session ended');
        return;
      }
      if (!subscribed.has(channel) && subscribed.size >= MAX_SUBSCRIPTIONS) {
        return send({ type: 'error', code: 'TOO_MANY_SUBSCRIPTIONS', channel });
      }
      hub.subscribe(channel, socket);
      subscribed.add(channel);
      send({ type: 'subscribed', channel });
    });

    socket.on('close', () => {
      if (recheck) clearInterval(recheck);
      hub.drop(socket);
    });
  });
};
