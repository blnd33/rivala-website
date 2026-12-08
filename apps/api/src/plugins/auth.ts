import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { PermissionKey } from '@rivala/shared';
import { prisma } from '../db';
import { config } from '../config';
import { AppError, forbidden, unauthenticated } from '../lib/errors';
import { SESSION_COOKIE, hashToken } from '../modules/auth/sessions';
import { permissionsForRoles } from '../modules/roles/service';

export interface AuthUser {
  id: string;
  sessionId: string;
  roles: string[];
  permissions: Set<string>;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
    authVia: 'cookie' | 'bearer' | null;
    authError: string | null;
  }
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const TOUCH_EVERY_MS = 5 * 60 * 1000;

function readToken(req: FastifyRequest): { token: string; via: 'cookie' | 'bearer' } | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return { token: header.slice(7).trim(), via: 'bearer' };
  const cookie = req.cookies?.[SESSION_COOKIE];
  if (cookie) return { token: cookie, via: 'cookie' };
  return null;
}

/**
 * CSRF defence for browser requests: anything mutating that is not bearer-authenticated
 * must carry the custom header (which a cross-site form cannot set) and, when the
 * browser sends an Origin, it must be one of ours.
 */
function checkCsrf(req: FastifyRequest) {
  if (!MUTATING.has(req.method) || req.authVia === 'bearer') return;
  if (req.headers['x-rivala-csrf'] !== '1') throw new AppError(403, 'CSRF', 'Request blocked: missing CSRF header.');
  const origin = req.headers.origin;
  if (origin && !config.webOrigins.includes(origin)) throw new AppError(403, 'CSRF', 'Request blocked: unexpected origin.');
}

export const authPlugin = fp(async (app) => {
  app.decorateRequest('user', null);
  app.decorateRequest('authVia', null);
  app.decorateRequest('authError', null);

  app.addHook('onRequest', async (req) => {
    const found = readToken(req);
    if (found) {
      req.authVia = found.via;
      const session = await prisma.session.findUnique({
        where: { tokenHash: hashToken(found.token) },
        include: { user: { select: { id: true, status: true, deletedAt: true, roles: { select: { role: { select: { key: true } } } } } } },
      });
      if (!session || session.expiresAt < new Date() || session.user.deletedAt) {
        if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
        req.authError = 'SESSION_EXPIRED';
      } else if (session.user.status === 'SUSPENDED') {
        await prisma.session.deleteMany({ where: { userId: session.userId } });
        req.authError = 'ACCOUNT_SUSPENDED';
      } else {
        const roles = session.user.roles.map((r) => r.role.key).sort();
        req.user = {
          id: session.userId,
          sessionId: session.id,
          roles,
          permissions: new Set(await permissionsForRoles(prisma, roles)),
        };
        if (Date.now() - session.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
          await prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } });
        }
      }
    }
    checkCsrf(req);
  });
});

export const requireAuth: preHandlerHookHandler = async (req: FastifyRequest, _reply: FastifyReply) => {
  if (req.user) return;
  if (req.authError === 'ACCOUNT_SUSPENDED') {
    throw unauthenticated('ACCOUNT_SUSPENDED', 'This account has been suspended.');
  }
  throw unauthenticated();
};

export function requirePermission(permission: PermissionKey): preHandlerHookHandler {
  return async (req, reply) => {
    await requireAuth.call(req.server, req, reply, () => undefined);
    if (!req.user!.permissions.has(permission)) throw forbidden();
  };
}

export function actorOf(req: FastifyRequest) {
  return { id: req.user!.id, ip: req.ip };
}
