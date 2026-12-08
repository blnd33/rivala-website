import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateAccountSchema,
} from '@rivala/shared';
import { config } from '../../config';
import { ok } from '../../lib/http';
import { requireAuth } from '../../plugins/auth';
import { SESSION_COOKIE, cookieOptions } from './sessions';
import * as auth from './service';

const authLimit = () => ({ rateLimit: { max: config.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } });

function meta(req: FastifyRequest) {
  return { ip: req.ip, userAgent: req.headers['user-agent'] };
}

/** Web clients get an HttpOnly cookie; mobile clients (x-rivala-client: mobile) get the token in the body. */
async function issueSession(req: FastifyRequest, reply: FastifyReply, userId: string, token: string) {
  const me = await auth.getMe(userId);
  if (req.headers['x-rivala-client'] === 'mobile') return { ...me, token };
  reply.setCookie(SESSION_COOKIE, token, cookieOptions());
  return me;
}

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/register',
    { config: authLimit(), schema: { tags: ['auth'], summary: 'Create an account', body: registerSchema } },
    async (req, reply) => {
      const { userId, token } = await auth.register(req.body, meta(req));
      reply.code(201);
      return ok(await issueSession(req, reply, userId, token));
    },
  );

  app.post(
    '/login',
    { config: authLimit(), schema: { tags: ['auth'], summary: 'Sign in with email, phone or username', body: loginSchema } },
    async (req, reply) => {
      const { userId, token } = await auth.login(req.body.identifier, req.body.password, meta(req));
      return ok(await issueSession(req, reply, userId, token));
    },
  );

  app.post('/logout', { schema: { tags: ['auth'] }, preHandler: requireAuth }, async (req, reply) => {
    await auth.logout(req.user!.sessionId);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return ok({ signedOut: true });
  });

  app.get('/me', { schema: { tags: ['auth'] }, preHandler: requireAuth }, async (req) => ok(await auth.getMe(req.user!.id)));

  app.patch(
    '/me',
    { schema: { tags: ['auth'], body: updateAccountSchema }, preHandler: requireAuth },
    async (req) => ok(await auth.updateAccount(req.user!.id, req.body)),
  );

  app.get('/sessions', { schema: { tags: ['auth'] }, preHandler: requireAuth }, async (req) =>
    ok(await auth.listSessions(req.user!.id, req.user!.sessionId)),
  );

  app.delete(
    '/sessions/:id',
    { schema: { tags: ['auth'], params: z.object({ id: z.string().uuid() }) }, preHandler: requireAuth },
    async (req) => {
      await auth.revokeSession(req.user!.id, req.params.id);
      return ok({ revoked: true });
    },
  );

  app.post(
    '/password/forgot',
    { config: authLimit(), schema: { tags: ['auth'], body: forgotPasswordSchema } },
    async (req) => {
      await auth.requestPasswordReset(req.body.email);
      return ok({ sent: true });
    },
  );

  app.post(
    '/password/reset',
    { config: authLimit(), schema: { tags: ['auth'], body: resetPasswordSchema } },
    async (req) => {
      await auth.resetPassword(req.body.token, req.body.password);
      return ok({ reset: true });
    },
  );
};
