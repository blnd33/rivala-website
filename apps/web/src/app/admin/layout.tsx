import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/admin-shell';
import { Forbidden } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/admin.server';
import { getSettings } from '@/lib/site';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · RIVALA Admin' }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const [{ me, can }, settings] = await Promise.all([requireAdmin(), getSettings()]);
  const permissions = me.roles.includes('super_admin') ? [...me.permissions, 'admin.access'] : me.permissions;
  const user = { name: me.profile?.fullName ?? me.username, avatarUrl: me.profile?.avatarUrl ?? null, role: me.roles[0] ?? 'user' };
  return (
    <AdminShell permissions={permissions} flags={settings.flags} user={user}>
      {can('admin.access') ? children : <Forbidden />}
    </AdminShell>
  );
}
