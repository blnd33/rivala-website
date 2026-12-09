import sharp from 'sharp';
import { AppError } from '../../lib/errors';

export type ImageSlot = 'AVATAR' | 'COVER' | 'TEAM_LOGO' | 'TEAM_COVER';

/** Output size per slot. Everything is centre-cropped to fill it. */
export const SLOT_SIZE: Record<ImageSlot, { width: number; height: number }> = {
  AVATAR: { width: 512, height: 512 },
  TEAM_LOGO: { width: 512, height: 512 },
  COVER: { width: 1600, height: 600 },
  TEAM_COVER: { width: 1600, height: 600 },
};

const unsupported = () => new AppError(415, 'UNSUPPORTED_MEDIA', 'Upload a JPEG, PNG or WebP image.');

/** Identifies the file from its first bytes. The name and declared type are never trusted. */
export function sniffImage(bytes: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/**
 * Re-encodes an upload: applies the camera orientation, crops to the slot, and writes a fresh
 * WebP without any metadata (EXIF, GPS, ICC comments). Only these bytes are ever stored.
 */
export async function processImage(bytes: Buffer, slot: ImageSlot) {
  if (!sniffImage(bytes)) throw unsupported();
  const { width, height } = SLOT_SIZE[slot];
  try {
    const { data, info } = await sharp(bytes, { limitInputPixels: 50_000_000, failOn: 'error' })
      .rotate()
      .resize(width, height, { fit: 'cover', position: 'centre' })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { webp: data, width: info.width, height: info.height };
  } catch {
    throw unsupported();
  }
}
