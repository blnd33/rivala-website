import { CountriesManager, type AdminCountry } from '@/components/admin/locations-manager';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet } from '@/lib/api.server';

export const metadata = { title: 'Countries' };

export default async function CountriesPage() {
  const { can } = await requireAdmin();
  if (!can('locations.write')) return <Forbidden />;
  const countries = await apiGet<AdminCountry[]>('/admin/countries');
  return (
    <>
      <PageHeader title="Countries" description="Countries people can pick when they sign up. A disabled country and its cities are hidden from sign-up." />
      <CountriesManager countries={countries} />
    </>
  );
}
