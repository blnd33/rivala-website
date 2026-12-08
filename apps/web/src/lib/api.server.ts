import 'server-only';
import { cookies, headers } from 'next/headers';
import { readEnvelope } from './api-error';

const API = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000') + '/api/v1';

/**
 * Server-side GET against the API, forwarding the visitor's session cookie so the API sees
 * the same user the browser is signed in as. Never cached: pages decide their own freshness.
 */
export async function apiGet<T>(path: string): Promise<T> {
  return (await apiGetPage<T>(path)).data;
}

export async function apiGetPage<T>(path: string) {
  const cookie = (await cookies()).toString();
  const forwarded = (await headers()).get('x-forwarded-for');
  const res = await fetch(API + path, {
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      ...(cookie ? { cookie } : {}),
      ...(forwarded ? { 'x-forwarded-for': forwarded } : {}),
    },
  });
  return readEnvelope<T>(res);
}

/** Like apiGet, but returns null instead of throwing (for optional data such as the current user). */
export async function apiTry<T>(path: string): Promise<T | null> {
  try {
    return await apiGet<T>(path);
  } catch {
    return null;
  }
}
