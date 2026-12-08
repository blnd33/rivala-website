'use client';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const axis = { stroke: 'var(--fg-muted)', fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltip = {
  contentStyle: { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, color: 'var(--fg)', fontSize: 12 },
  labelStyle: { color: 'var(--fg-muted)' },
  cursor: { fill: 'rgb(127 127 127 / 0.08)' },
} as const;

/** Daily sign-ups, filled to include days with none so the line does not skip. */
export function GrowthChart({ data, from, to }: { data: { date: string; count: number }[]; from: string; to: string }) {
  const byDay = new Map(data.map((d) => [d.date, d.count]));
  const days: { date: string; label: string; count: number }[] = [];
  for (let t = new Date(from.slice(0, 10)).getTime(); t <= new Date(to.slice(0, 10)).getTime(); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    days.push({ date, label: date.slice(5), count: byDay.get(date) ?? 0 });
  }
  return (
    <div className="h-64 w-full" role="img" aria-label={`New registrations per day, ${days.length} days`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <defs>
            <linearGradient id="growth" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#EC2743" stopOpacity={0.45} />
              <stop offset="100%" stopColor="#EC2743" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axis} allowDecimals={false} />
          <Tooltip {...tooltip} formatter={(v) => [v, 'Sign-ups']} />
          <Area type="monotone" dataKey="count" stroke="#EC2743" strokeWidth={2} fill="url(#growth)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SportsChart({ data }: { data: { name: string; players: number; matches: number }[] }) {
  return (
    <div className="h-72 w-full" role="img" aria-label="Players and matches per sport">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 8 }} barGap={2}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" {...axis} allowDecimals={false} />
          <YAxis type="category" dataKey="name" {...axis} width={110} />
          <Tooltip {...tooltip} />
          <Bar dataKey="players" name="Players" fill="#EC2743" radius={[0, 3, 3, 0]} barSize={8} />
          <Bar dataKey="matches" name="Matches" fill="#3F7389" radius={[0, 3, 3, 0]} barSize={8} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
