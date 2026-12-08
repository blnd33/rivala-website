import { GrowthChart, SportsChart } from '@/components/admin/charts';
import { Forbidden, Kpi, PageHeader } from '@/components/admin/ui';
import { Card } from '@/components/ui/card';
import { requireAdmin } from '@/lib/admin.server';
import { apiGet } from '@/lib/api.server';
import { formatNumber } from '@/lib/format';

export const metadata = { title: 'Dashboard' };

type Dashboard = {
  range: { from: string; to: string };
  totals: { users: number; activePlayers: number; teams: number; activeTournaments: number; upcomingMatches: number; completedMatches: number; venues: number };
  newRegistrations: number;
  userGrowth: { date: string; count: number }[];
  popularSports: { name: string; slug: string; players: number; matches: number }[];
  activeCities: { name: string; count: number }[];
  pending: { matchApprovals: number; tournamentRegistrations: number };
};

export default async function AdminDashboard() {
  // The layout renders in parallel with this page, so the page guards its own fetch.
  const { can } = await requireAdmin();
  if (!can('admin.access')) return <Forbidden />;
  const d = await apiGet<Dashboard>('/admin/dashboard');
  const n = (v: number) => formatNumber(v, 'en');
  const maxCity = Math.max(1, ...d.activeCities.map((c) => c.count));
  return (
    <>
      <PageHeader title="Dashboard" description="Live counts from the database. Registrations cover the last 30 days." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Users" value={n(d.totals.users)} hint={`${n(d.newRegistrations)} new in 30 days`} tone="accent" />
        <Kpi label="Active players" value={n(d.totals.activePlayers)} hint="Signed in within 30 days" />
        <Kpi label="Teams" value={n(d.totals.teams)} />
        <Kpi label="Active tournaments" value={n(d.totals.activeTournaments)} />
        <Kpi label="Upcoming matches" value={n(d.totals.upcomingMatches)} />
        <Kpi label="Completed matches" value={n(d.totals.completedMatches)} />
        <Kpi label="Venues" value={n(d.totals.venues)} />
        <Kpi label="Awaiting approval" value={n(d.pending.matchApprovals + d.pending.tournamentRegistrations)} hint={`${d.pending.matchApprovals} results · ${d.pending.tournamentRegistrations} entries`} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="min-w-0 p-5 xl:col-span-7">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">User growth</h2>
          <p className="mb-4 text-xs text-muted">New registrations per day</p>
          <GrowthChart data={d.userGrowth} from={d.range.from} to={d.range.to} />
        </Card>
        <Card className="min-w-0 p-5 xl:col-span-5">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">Most active cities</h2>
          <p className="mb-4 text-xs text-muted">Players, teams and venues per city</p>
          {d.activeCities.length === 0 ? (
            <p className="text-sm text-muted">No activity yet.</p>
          ) : (
            <ul className="space-y-3">
              {d.activeCities.map((c) => (
                <li key={c.name}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="text-fg">{c.name}</span>
                    <span className="tabular text-muted">{n(c.count)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-raised">
                    <div className="h-full rounded-full bg-away" style={{ width: `${(c.count / maxCity) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="min-w-0 p-5 xl:col-span-12">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold uppercase tracking-tight">Popular sports</h2>
              <p className="text-xs text-muted">Registered players and matches per sport</p>
            </div>
            <p className="flex items-center gap-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-xs bg-rival-500" aria-hidden /> Players
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-xs bg-[#3F7389]" aria-hidden /> Matches
              </span>
            </p>
          </div>
          <SportsChart data={d.popularSports} />
        </Card>
      </div>
    </>
  );
}
