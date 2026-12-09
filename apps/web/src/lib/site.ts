import 'server-only';
import { cache } from 'react';
import type { MeDto, PublicSettingsDto } from '@rivala/shared';
import { apiTry } from './api.server';

export const FALLBACK_SETTINGS: PublicSettingsDto = {
  branding: { name: 'RIVALA', slogan: 'Two Rivals. One Arena.', logoUrl: null, faviconUrl: null },
  contact: { email: null, phone: null, address: null },
  socials: [],
  seo: { title: 'RIVALA', description: '' },
  maintenance: { enabled: false, message: '' },
  locales: ['en', 'ar', 'ckb', 'kmr'],
  uploads: { maxBytes: 5_242_880 },
  flags: {},
};

/** One settings + session lookup per request, shared by layouts, pages and metadata. */
export const getSettings = cache(async () => (await apiTry<PublicSettingsDto>('/settings/public')) ?? FALLBACK_SETTINGS);
export const getMe = cache(async () => apiTry<MeDto>('/auth/me'));

export type NavUser = {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  rivalaId: string | null;
  isAdmin: boolean;
};

export function toNavUser(me: MeDto | null): NavUser | null {
  if (!me) return null;
  return {
    id: me.id,
    username: me.username,
    fullName: me.profile?.fullName ?? me.username,
    avatarUrl: me.profile?.avatarUrl ?? null,
    rivalaId: me.rivalaId,
    isAdmin: me.permissions.includes('admin.access') || me.roles.includes('super_admin'),
  };
}

export type NavItem = { key: string; href: string };

/**
 * Header items. A module whose flag is off links to its section on the homepage instead of
 * an unbuilt page, so nothing in the navigation leads to an empty screen.
 */
export function navItems(flags: Record<string, boolean>): NavItem[] {
  const item = (key: string, flag: string, anchor: string | null): NavItem | null =>
    flags[flag] ? { key, href: `/${key}` } : anchor ? { key, href: `/#${anchor}` } : null;
  return [
    { key: 'home', href: '/' },
    item('rankings', 'module.rankings', 'rankings'),
    item('players', 'module.players', null),
    item('teams', 'module.teams', null),
    item('matches', 'module.matches', 'live'),
    item('tournaments', 'module.tournaments', 'tournaments'),
    item('venues', 'module.venues', 'venues'),
    item('news', 'module.news', 'news'),
    item('store', 'module.store', null),
  ].filter((x): x is NavItem => x !== null);
}
