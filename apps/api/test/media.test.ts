import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { storage } from '../src/modules/media/storage';
import { sniffImage } from '../src/modules/media/images';
import { ORIGIN, asUser, createTestApp, createUser, login, resetDb } from './helpers';

let app: FastifyInstance;
let cookie: string;
let userId: string;

/** Builds a multipart/form-data body with one file field. */
export function multipart(bytes: Buffer, filename = 'photo.jpg', type = 'image/jpeg') {
  const boundary = `----rivala${Math.random().toString(16).slice(2)}`;
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { payload: Buffer.concat([head, bytes, tail]), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

const png = (w = 800, h = 600) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 236, g: 39, b: 67 } } }).png().toBuffer();

async function upload(bytes: Buffer, route = 'avatar', name?: string, headers: Record<string, string> = asUser(cookie)) {
  const body = multipart(bytes, name);
  return app.inject({ method: 'POST', url: `/api/v1/me/${route}`, headers: { ...headers, ...body.headers }, payload: body.payload });
}

beforeEach(async () => {
  await resetDb();
  app = await createTestApp();
  const u = await createUser();
  userId = u.id;
  cookie = await login(app, u.email);
});

describe('profile images', () => {
  it('re-encodes an avatar to a 512×512 WebP and records it', async () => {
    const res = await upload(await png());
    expect(res.statusCode).toBe(200);
    const { url, width, height } = res.json().data;
    expect(url).toMatch(/^\/media\/avatar\/[0-9a-f-]{36}\.webp$/);
    expect([width, height]).toEqual([512, 512]);
    const path = storage.pathOf(url)!;
    const stored = await readFile(storage.filePath(path));
    expect(sniffImage(stored)).toBe('webp');
    expect(await prisma.mediaAsset.count({ where: { path, ownerUserId: userId, kind: 'AVATAR' } })).toBe(1);
    expect((await prisma.userProfile.findUnique({ where: { userId } }))?.avatarUrl).toBe(url);

    const served = await app.inject({ method: 'GET', url });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['cache-control']).toContain('immutable');
  });

  it('crops covers to 1600×600', async () => {
    const res = await upload(await png(1000, 1000), 'cover');
    expect([res.json().data.width, res.json().data.height]).toEqual([1600, 600]);
  });

  it('deletes the old file when a new image replaces it, and on removal', async () => {
    const first = (await upload(await png())).json().data.url;
    const second = (await upload(await png(300, 300))).json().data.url;
    expect(existsSync(storage.filePath(storage.pathOf(first)!))).toBe(false);
    expect(await prisma.mediaAsset.count()).toBe(1);
    const del = await app.inject({ method: 'DELETE', url: '/api/v1/me/avatar', headers: asUser(cookie) });
    expect(del.statusCode).toBe(200);
    expect(existsSync(storage.filePath(storage.pathOf(second)!))).toBe(false);
    expect(await prisma.mediaAsset.count()).toBe(0);
    expect((await prisma.userProfile.findUnique({ where: { userId } }))?.avatarUrl).toBeNull();
  });

  it('rejects an SVG renamed to .jpg', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>');
    const res = await upload(svg, 'avatar', 'x.jpg');
    expect(res.statusCode).toBe(415);
    expect(res.json().error.code).toBe('UNSUPPORTED_MEDIA');
    expect(await prisma.mediaAsset.count()).toBe(0);
  });

  it('rejects an HTML file and a corrupt JPEG', async () => {
    expect((await upload(Buffer.from('<html><script>1</script></html>'))).statusCode).toBe(415);
    expect((await upload(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]))).statusCode).toBe(415);
  });

  it('rejects files over the upload limit', async () => {
    await prisma.platformSetting.create({ data: { key: 'uploads', value: { maxBytes: 100_000 } } });
    const { invalidateSettings } = await import('../src/modules/settings/service');
    invalidateSettings();
    const big = await sharp({ create: { width: 2000, height: 2000, channels: 3, background: '#000' } })
      .png({ compressionLevel: 0 })
      .toBuffer();
    const res = await upload(big);
    expect(res.statusCode).toBe(413);
    expect(res.json().error.code).toBe('FILE_TOO_LARGE');
  });

  it('strips EXIF metadata, including GPS', async () => {
    const jpeg = await sharp(await png())
      .jpeg()
      .withExif({ IFD0: { Copyright: 'secret', Artist: 'Someone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '36/1 51/1 0/1' } })
      .toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();
    const url = (await upload(jpeg)).json().data.url;
    const meta = await sharp(await readFile(storage.filePath(storage.pathOf(url)!))).metadata();
    expect(meta.exif).toBeUndefined();
  });

  it('requires sign-in and the CSRF header', async () => {
    expect((await upload(await png(), 'avatar', undefined, { origin: ORIGIN, 'x-rivala-csrf': '1' })).statusCode).toBe(401);
    expect((await upload(await png(), 'avatar', undefined, { cookie, origin: ORIGIN })).statusCode).toBe(403);
  });

  it('serves only well-formed media paths', async () => {
    expect((await app.inject({ method: 'GET', url: '/media/avatar/../../etc/passwd' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/media/avatar/00000000-0000-0000-0000-000000000000.webp' })).statusCode).toBe(404);
  });
});
