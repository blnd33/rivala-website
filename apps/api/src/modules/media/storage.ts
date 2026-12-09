import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { config } from '../../config';

/** Where uploaded files live. A local folder now; an S3-compatible driver can implement the same. */
export interface Storage {
  put(path: string, bytes: Buffer): Promise<void>;
  remove(path: string): Promise<void>;
  url(path: string): string;
  /** The stored path for a URL this storage produced, or null for any other URL. */
  pathOf(url: string): string | null;
}

/** Paths are `<kind>/<uuid>.webp`; nothing else is accepted, so no path can escape the folder. */
export const MEDIA_PATH = /^(avatar|cover|team-logo|team-cover)\/[0-9a-f-]{36}\.webp$/;

export class LocalDiskStorage implements Storage {
  readonly root: string;

  constructor(dir: string, private readonly publicUrl: string) {
    this.root = resolve(dir);
  }

  private file(path: string) {
    if (!MEDIA_PATH.test(path)) throw new Error(`Invalid media path: ${path}`);
    return join(this.root, path);
  }

  async put(path: string, bytes: Buffer) {
    const target = this.file(path);
    await mkdir(dirname(target), { recursive: true });
    const tmp = `${target}.partial`;
    await writeFile(tmp, bytes);
    await rename(tmp, target);
  }

  async remove(path: string) {
    await unlink(this.file(path)).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') throw e;
    });
  }

  url(path: string) {
    return `${this.publicUrl.replace(/\/$/, '')}/${path}`;
  }

  pathOf(url: string) {
    const prefix = `${this.publicUrl.replace(/\/$/, '')}/`;
    if (!url.startsWith(prefix)) return null;
    const path = url.slice(prefix.length);
    return MEDIA_PATH.test(path) ? path : null;
  }

  filePath(path: string) {
    return this.file(path);
  }
}

export const storage = new LocalDiskStorage(config.MEDIA_DIR, config.MEDIA_PUBLIC_URL);
