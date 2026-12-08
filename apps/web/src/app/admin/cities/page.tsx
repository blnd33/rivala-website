import { CitiesManager, type AdminCity, type AdminCountry } from '@/components/admin/locations-manager';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet } from '@/lib/api.server';

export const metadata = { title: 'Cities' };

export default async function CitiesPage() {
  const { can } = await requireAdmin();
  if (!can('locations.write')) return <Forbidden />;
  const [cities, countries] = await Promise.all([apiGet<AdminCity[]>('/admin/cities'), apiGet<AdminCountry[]>('/admin/countries')]);
  return (
    <>
      <PageHeader title="Cities" description="Cities for player profiles, teams, venues and tournaments. Each one belongs to a country." />
      <CitiesManager cities={cities} countries={countries} />
    </>
  );
}
