import { SportsManager, type AdminSport } from '@/components/admin/sports-manager';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { EmptyState } from '@/components/ui/states';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet, apiTry } from '@/lib/api.server';

export const metadata = { title: 'Sports' };

export default async function SportsPage() {
  const { can } = await requireAdmin();
  if (!can('sports.write')) return <Forbidden />;
  const [sports, seasons] = await Promise.all([apiGet<AdminSport[]>('/admin/sports'), apiTry<{ id: string; name: string; status: string }[]>('/seasons')]);
  // Offering "recompute this season" after a rule change needs the permission to rebuild rankings.
  const active = can('rankings.write') ? (seasons ?? []).find((s) => s.status === 'ACTIVE') : undefined;
  return (
    <>
      <PageHeader
        title="Sports"
        description="Each sport sets its format, ranking method and tracked stats. A disabled sport disappears from the website at once."
      />
      {sports.length === 0 ? <EmptyState message="No sports yet. Create the first one." /> : null}
      <SportsManager sports={sports} activeSeason={active ? { id: active.id, name: active.name } : null} />
    </>
  );
}
