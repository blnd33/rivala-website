import type { AdminSeason } from '@/components/admin/admin-types';
import { SeasonsManager } from '@/components/admin/seasons-manager';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { EmptyState } from '@/components/ui/states';
import { requireAdminModule } from '@/lib/admin.server';
import { apiGet } from '@/lib/api.server';

export const metadata = { title: 'Seasons' };

export default async function AdminSeasonsPage() {
  const { allowed } = await requireAdminModule('seasons.write', 'module.rankings');
  if (!allowed) return <Forbidden />;
  const seasons = await apiGet<AdminSeason[]>('/admin/seasons');
  return (
    <>
      <PageHeader
        title="Seasons"
        description="One season runs at a time. Create a draft, activate it when the last one is closed, and archive old seasons to take them off the public picker."
      />
      {seasons.length === 0 ? <EmptyState message="No seasons yet. Create the first draft." /> : null}
      <SeasonsManager seasons={seasons} />
    </>
  );
}
