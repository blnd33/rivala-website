import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { config } from '../../config';
import { AppError, badRequest } from '../../lib/errors';
import { ok } from '../../lib/http';
import { requireAuth } from '../../plugins/auth';
import { getSetting } from '../settings/service';
import { MEDIA_PATH, storage } from './storage';
import { removeImage, replaceImage, type ImageTarget } from './service';

/** Reads the single uploaded file, enforcing the size limit from settings. */
export async function readUpload(req: FastifyRequest): Promise<Buffer> {
  if (!req.isMultipart()) throw badRequest('NO_FILE', 'Send the image as multipart/form-data in a field named "file".');
  const { maxBytes } = await getSetting('uploads');
  const file = await req.file({ limits: { fileSize: maxBytes, files: 1 } });
  if (!file) throw badRequest('NO_FILE', 'Choose an image to upload.');
  const bytes = await file.toBuffer().catch((e: { code?: string }) => {
    if (e.code === 'FST_REQ_FILE_TOO_LARGE') return null;
    throw e;
  });
  if (!bytes || file.file.truncated) {
    throw new AppError(413, 'FILE_TOO_LARGE', `Images can be at most ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  }
  return bytes;
}

/** Uploads are limited per user, not per address, since many players share mobile carrier IPs. */
export const uploadRateLimit = {
  rateLimit: {
    max: config.isTest ? 1000 : 20,
    timeWindow: '1 hour',
    hook: 'preHandler' as const,
    keyGenerator: (req: FastifyRequest) => req.user?.id ?? req.ip,
  },
};

const profileTarget = (userId: string, field: 'avatarUrl' | 'coverUrl'): ImageTarget => ({
  read: async (tx) => (await tx.userProfile.findUnique({ where: { userId }, select: { [field]: true } }))?.[field] ?? null,
  write: async (tx, url) => {
    await tx.userProfile.update({ where: { userId }, data: { [field]: url } });
  },
});

export const meMediaRoutes: FastifyPluginAsync = async (app) => {
  const tags = ['me'];
  for (const [slot, field, route] of [
    ['AVATAR', 'avatarUrl', 'avatar'],
    ['COVER', 'coverUrl', 'cover'],
  ] as const) {
    app.post(`/me/${route}`, { schema: { tags }, preHandler: requireAuth, config: uploadRateLimit }, async (req) => {
      const bytes = await readUpload(req);
      return ok(await replaceImage({ ownerUserId: req.user!.id, slot, bytes, target: profileTarget(req.user!.id, field) }));
    });
    app.delete(`/me/${route}`, { schema: { tags }, preHandler: requireAuth }, async (req) => ok(await removeImage(profileTarget(req.user!.id, field))));
  }
};

/**
 * Serves stored images in development. In production Nginx serves /media/ straight from the
 * volume and never reaches the API.
 */
export const mediaFileRoutes: FastifyPluginAsync = async (app) => {
  app.get('/media/*', { schema: { hide: true } }, async (req, reply) => {
    const path = (req.params as { '*': string })['*'];
    if (!MEDIA_PATH.test(path)) throw new AppError(404, 'NOT_FOUND', 'Image not found.');
    const file = storage.filePath(path);
    const info = await stat(file).catch(() => null);
    if (!info) throw new AppError(404, 'NOT_FOUND', 'Image not found.');
    return reply
      .header('content-type', 'image/webp')
      .header('content-length', info.size)
      .header('cache-control', 'public, max-age=31536000, immutable')
      .header('x-content-type-options', 'nosniff')
      .send(createReadStream(file));
  });
};
