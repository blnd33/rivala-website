import Link from 'next/link';
import { GrowthChart, SportsChart } from '@/components/admin/charts';
import { RANGE_PRESETS, resolveRange } from '@/components/admin/date-range';
import { Forbidden, Kpi, PageHeader } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/field';
import { cn } from '@/lib/cn';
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

type Search = { range?: string; from?: string; to?: string };

function RangePicker({ active, custom }: { active: string | null; custom: { from: string; to: string } | null }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <nav aria-label="Period" className="flex rounded-md border border-border p-0.5 text-sm">
        {RANGE_PRESETS.map((p) => (
          <Link
            key={p.key}
            href={`/admin?range=${p.key}`}
            aria-current={active === p.key ? 'true' : undefined}
            className={cn(
              'rounded px-3 py-1.5 text-muted hover:text-fg',
              active === p.key && 'bg-surface-raised font-semibold text-fg',
            )}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <form className="flex flex-wrap items-center gap-2" aria-label="Custom period">
        <label className="flex items-center gap-2 text-xs text-muted">
          From
          <Input type="date" name="from" required defaultValue={custom?.from} className="w-40" />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted">
          To
          <Input type="date" name="to" required defaultValue={custom?.to} className="w-40" />
        </label>
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </form>
    </div>
  );
}

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<Search> }) {
  // The layout renders in parallel with this page, so the page guards its own fetch.
  const { can } = await requireAdmin();
  if (!can('admin.access')) return <Forbidden />;
  const range = resolveRange(await searchParams);
  const query = new URLSearchParams({ from: range.from.toISOString(), to: range.to.toISOString() });
  const d = await apiGet<Dashboard>(`/admin/dashboard?${query}`);
  const n = (v: number) => formatNumber(v, 'en');
  const maxCity = Math.max(1, ...d.activeCities.map((c) => c.count));
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Live counts from the database. New registrations and the growth chart cover ${range.custom ? `${range.custom.from} to ${range.custom.to}` : range.phrase.replace('in ', '')}.`}
        actions={<RangePicker active={range.preset} custom={range.custom} />}
      />
      {range.error ? (
        <p role="alert" className="-mt-4 mb-6 text-sm text-danger">
          {range.error} Showing the last 30 days instead.
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Users" value={n(d.totals.users)} hint={`${n(d.newRegistrations)} new ${range.phrase}`} tone="accent" />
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
          <p className="mb-4 text-xs text-muted">New registrations per day, {range.custom ? 'selected period' : range.phrase.replace('in the ', '')}</p>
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
