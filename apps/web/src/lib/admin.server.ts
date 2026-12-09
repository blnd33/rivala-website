import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { getMe, getSettings } from './site';

/** Signed-in user with their permissions, or a redirect to sign in. */
export async function requireAdmin() {
  const me = await getMe();
  if (!me) redirect('/login?next=/admin');
  const can = (permission: string) => me.permissions.includes(permission) || me.roles.includes('super_admin');
  return { me, can };
}

/**
 * For pages of a switchable module: the page exists only while the module is on (the same rule
 * as the public site), and only for a role with the permission.
 */
export async function requireAdminModule(permission: string, flag: string) {
  const [admin, settings] = await Promise.all([requireAdmin(), getSettings()]);
  if (!settings.flags[flag]) notFound();
  return { ...admin, allowed: admin.can(permission), flags: settings.flags };
}
