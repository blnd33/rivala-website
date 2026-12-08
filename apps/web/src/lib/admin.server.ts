import 'server-only';
import { redirect } from 'next/navigation';
import { getMe } from './site';

/** Signed-in user with their permissions, or a redirect to sign in. */
export async function requireAdmin() {
  const me = await getMe();
  if (!me) redirect('/login?next=/admin');
  const can = (permission: string) => me.permissions.includes(permission) || me.roles.includes('super_admin');
  return { me, can };
}
