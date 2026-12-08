import { RolesManager, type PermissionRow, type RoleRow } from '@/components/admin/roles-manager';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet } from '@/lib/api.server';

export const metadata = { title: 'Roles & permissions' };

export default async function RolesPage() {
  const { can } = await requireAdmin();
  if (!can('roles.manage')) return <Forbidden />;
  const [roles, permissions] = await Promise.all([apiGet<RoleRow[]>('/admin/roles'), apiGet<PermissionRow[]>('/admin/permissions')]);
  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="Each role is a set of permissions. The API checks these on every request, so a change applies on the user's next action."
      />
      <RolesManager roles={roles} permissions={permissions} />
    </>
  );
}
