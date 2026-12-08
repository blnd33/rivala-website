'use client';
import { readEnvelope } from './api-error';

/**
 * Browser-side calls go to the same origin (`/api/*` is rewritten to the API), so the
 * HttpOnly session cookie travels automatically. The CSRF header marks the request as
 * coming from our own scripts.
 */
export async function apiSend<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const res = await fetch('/api/v1' + path, {
    method,
    credentials: 'same-origin',
    headers: {
      accept: 'application/json',
      'x-rivala-csrf': '1',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (await readEnvelope<T>(res)).data;
}

export async function apiFetch<T>(path: string) {
  const res = await fetch('/api/v1' + path, { credentials: 'same-origin', headers: { accept: 'application/json' } });
  return readEnvelope<T>(res);
}
