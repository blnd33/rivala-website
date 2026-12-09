import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import multipart from '@fastify/multipart';
import websocket from '@fastify/websocket';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { config } from './config';
import { AppError } from './lib/errors';
import { Prisma } from './db';
import { authPlugin } from './plugins/auth';
import { authRoutes } from './modules/auth/routes';
import { realtimeRoutes } from './modules/realtime/routes';
import { registerModules } from './modules';
import { mediaFileRoutes } from './modules/media/routes';

export async function buildApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger === false ? false : { level: config.LOG_LEVEL },
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } });
  await app.register(cors, { origin: config.webOrigins, credentials: true });
  await app.register(cookie);
  await app.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      code: 'RATE_LIMITED',
      error: 'Too Many Requests',
      message: `Too many requests. Try again in ${Math.ceil(ctx.ttl / 1000)} seconds.`,
    }),
  });
  await app.register(swagger, {
    openapi: {
      info: { title: 'RIVALA API', description: 'Two Rivals. One Arena. — REST API v1', version: '1.0.0' },
      components: {
        securitySchemes: {
          cookieAuth: { type: 'apiKey', in: 'cookie', name: 'rivala_session' },
          bearerAuth: { type: 'http', scheme: 'bearer' },
        },
      },
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/api/docs' });
  // Per-upload size limits come from the `uploads` setting (media/routes.ts); this is the hard ceiling.
  await app.register(multipart, { limits: { fileSize: 20_000_000, files: 1, fields: 5 } });
  await app.register(websocket);
  await app.register(authPlugin);

  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } });
    }
    if (hasZodFastifySchemaValidationErrors(err)) {
      const details: Record<string, string> = {};
      for (const issue of err.validation) {
        const path = (issue.instancePath || '').replace(/^\//, '').replace(/\//g, '.') || 'body';
        details[path] ??= issue.message ?? 'Invalid value';
      }
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Some fields need attention.', details } });
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') return reply.status(409).send({ error: { code: 'CONFLICT', message: 'This record already exists.' } });
      if (err.code === 'P2025') return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Record not found.' } });
      if (err.code === 'P2003') return reply.status(409).send({ error: { code: 'IN_USE', message: 'This record is still in use.' } });
    }
    if (err.statusCode === 429 || (err as { code?: string }).code === 'RATE_LIMITED') {
      return reply.status(429).send({ error: { code: 'RATE_LIMITED', message: err.message } });
    }
    if (err.statusCode && err.statusCode < 500) {
      return reply.status(err.statusCode).send({ error: { code: err.code ?? 'BAD_REQUEST', message: err.message } });
    }
    req.log.error(err);
    return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Something went wrong on our side.' } });
  });

  app.setNotFoundHandler((req, reply) =>
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.url.split('?')[0]}` } }),
  );

  await app.register(mediaFileRoutes);

  await app.register(
    async (v1) => {
      v1.get('/health', { schema: { tags: ['system'] } }, async () => ({ data: { status: 'ok' } }));
      await v1.register(authRoutes, { prefix: '/auth' });
      await v1.register(realtimeRoutes);
      await registerModules(v1);
    },
    { prefix: '/api/v1' },
  );

  return app;
}
