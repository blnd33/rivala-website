import 'server-only';
import { notFound, redirect } from 'next/navigation';
import type { MeDto, SportDto, SportWithFieldsDto } from '@rivala/shared';
import { ApiError } from './api-error';
import { apiGet, apiTry } from './api.server';
import { getMe, getSettings } from './site';

/** Pages of a module that is switched off do not exist. */
export async function requireFlag(flag: string) {
  const settings = await getSettings();
  if (!settings.flags[flag]) notFound();
  return settings;
}

/** The signed-in user, or a redirect to sign-in that comes back to `path`. */
export async function requireMe(path: string): Promise<MeDto> {
  const me = await getMe();
  if (!me) redirect(`/login?next=${encodeURIComponent(path)}`);
  return me;
}

/** Every enabled sport with its registration questions. */
export async function sportsWithFields(): Promise<SportWithFieldsDto[]> {
  const sports = (await apiTry<SportDto[]>('/sports')) ?? [];
  return Promise.all(sports.map((s) => apiGet<SportWithFieldsDto>(`/sports/${s.slug}`)));
}

/** Search params arrive as string | string[]; pages only ever want one value. */
export function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v || undefined;
}

/** GET that turns the API's 404 into this page's 404. */
export async function apiOr404<T>(path: string): Promise<T> {
  try {
    return await apiGet<T>(path);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
}
