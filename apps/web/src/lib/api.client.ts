'use client';
import { ApiError, readEnvelope } from './api-error';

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

/**
 * Multipart upload with progress. XHR rather than fetch because fetch cannot report upload
 * progress. Resolves with the API's `data`, rejects with an ApiError like the other helpers.
 */
export function apiUpload<T>(path: string, file: File, onProgress?: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/v1' + path);
    xhr.withCredentials = true;
    xhr.setRequestHeader('accept', 'application/json');
    xhr.setRequestHeader('x-rivala-csrf', '1');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      const res = new Response(xhr.responseText || null, { status: xhr.status || 500 });
      readEnvelope<T>(res).then((body) => resolve(body.data), reject);
    };
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK', 'Network error'));
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}
