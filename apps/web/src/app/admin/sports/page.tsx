import { SportsManager, type AdminSport } from '@/components/admin/sports-manager';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { EmptyState } from '@/components/ui/states';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet } from '@/lib/api.server';

export const metadata = { title: 'Sports' };

export default async function SportsPage() {
  const { can } = await requireAdmin();
  if (!can('sports.write')) return <Forbidden />;
  const sports = await apiGet<AdminSport[]>('/admin/sports');
  return (
    <>
      <PageHeader
        title="Sports"
        description="Each sport sets its format, ranking method and tracked stats. A disabled sport disappears from the website at once."
      />
      {sports.length === 0 ? <EmptyState message="No sports yet. Create the first one." /> : null}
      <SportsManager sports={sports} />
    </>
  );
}
