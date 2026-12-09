import { randomUUID } from 'node:crypto';
import { prisma, type Tx } from '../../db';
import { processImage, type ImageSlot } from './images';
import { storage } from './storage';

const FOLDER: Record<ImageSlot, string> = { AVATAR: 'avatar', COVER: 'cover', TEAM_LOGO: 'team-logo', TEAM_COVER: 'team-cover' };

/** Where an image is attached: how to read the current URL and how to set a new one. */
export interface ImageTarget {
  read(tx: Tx): Promise<string | null>;
  write(tx: Tx, url: string | null): Promise<void>;
  /** Extra writes in the same transaction, e.g. an audit row. */
  after?(tx: Tx, change: { before: string | null; after: string | null }): Promise<void>;
}

async function forgetOld(tx: Tx, url: string | null) {
  const path = url ? storage.pathOf(url) : null;
  if (path) await tx.mediaAsset.deleteMany({ where: { path } });
  return path;
}

/**
 * Encodes and stores a new image, points the target at it, and deletes the image it replaced
 * once the change has committed. If anything fails, the new file is removed again.
 */
export async function replaceImage(input: { ownerUserId: string | null; slot: ImageSlot; bytes: Buffer; target: ImageTarget }) {
  const image = await processImage(input.bytes, input.slot);
  const path = `${FOLDER[input.slot]}/${randomUUID()}.webp`;
  const url = storage.url(path);
  await storage.put(path, image.webp);
  let oldPath: string | null = null;
  try {
    await prisma.$transaction(async (tx) => {
      const before = await input.target.read(tx);
      await tx.mediaAsset.create({
        data: { ownerUserId: input.ownerUserId, kind: input.slot, path, bytes: image.webp.length, width: image.width, height: image.height },
      });
      await input.target.write(tx, url);
      oldPath = await forgetOld(tx, before);
      await input.target.after?.(tx, { before, after: url });
    });
  } catch (e) {
    await storage.remove(path);
    throw e;
  }
  if (oldPath) await storage.remove(oldPath);
  return { url, width: image.width, height: image.height };
}

/** Clears the target's image and deletes the stored file, if RIVALA stored it. */
export async function removeImage(target: ImageTarget) {
  let oldPath: string | null = null;
  await prisma.$transaction(async (tx) => {
    const before = await target.read(tx);
    await target.write(tx, null);
    oldPath = await forgetOld(tx, before);
    await target.after?.(tx, { before, after: null });
  });
  if (oldPath) await storage.remove(oldPath);
  return { url: null };
}
