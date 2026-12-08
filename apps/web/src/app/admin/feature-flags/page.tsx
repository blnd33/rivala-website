import { FlagsList, type Flag } from '@/components/admin/flags-list';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet } from '@/lib/api.server';

export const metadata = { title: 'Feature flags' };

export default async function FeatureFlagsPage() {
  const { can } = await requireAdmin();
  if (!can('settings.write')) return <Forbidden />;
  const flags = await apiGet<Flag[]>('/admin/feature-flags');
  return (
    <>
      <PageHeader title="Feature flags" description="Switch parts of the platform on or off without a release. Changes reach visitors on their next page load." />
      <FlagsList flags={flags} />
    </>
  );
}
