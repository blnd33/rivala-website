'use client';
import { useLocale, useTranslations } from 'next-intl';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { RankingPointDto } from '@rivala/shared';
import { formatDate, formatNumber } from '@/lib/format';

/** Dot style per kind of change: matches are small accent dots, carryover and admin changes stand out. */
const DOT: Record<RankingPointDto['kind'], { fill: string; r: number; stroke: string }> = {
  match: { fill: 'var(--color-accent)', r: 2.5, stroke: 'var(--color-accent)' },
  carryover: { fill: 'var(--color-gold)', r: 5, stroke: 'var(--color-surface)' },
  adjustment: { fill: 'var(--color-away)', r: 5, stroke: 'var(--color-surface)' },
};

type Point = RankingPointDto & { t: number };

function Dot(props: { cx?: number; cy?: number; payload?: Point }) {
  const { cx, cy, payload } = props;
  if (cx === undefined || cy === undefined || !payload) return null;
  const d = DOT[payload.kind];
  return <circle cx={cx} cy={cy} r={d.r} fill={d.fill} stroke={d.stroke} strokeWidth={2} />;
}

/** Points after each change this season. */
export function RatingChart({ history }: { history: RankingPointDto[] }) {
  const t = useTranslations('players');
  const locale = useLocale();
  if (history.length < 2) return <p className="text-sm text-muted">{t('chartEmpty')}</p>;
  const data: Point[] = history.map((h) => ({ ...h, t: new Date(h.at).getTime() }));
  return (
    <figure>
      <div className="h-64 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(v: number) => formatDate(new Date(v), locale, { day: 'numeric', month: 'short' })}
              tick={{ fill: 'var(--color-muted)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              minTickGap={32}
            />
            <YAxis
              domain={['auto', 'auto']}
              tick={{ fill: 'var(--color-muted)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => formatNumber(v, locale)}
              width={52}
            />
            <Tooltip
              contentStyle={{ background: 'var(--color-surface)', border: '1px solid var(--color-line)', borderRadius: 8, fontSize: 12 }}
              labelFormatter={(v) => formatDate(new Date(Number(v)), locale)}
              formatter={(v, _n, item) => [formatNumber(Number(v), locale), t(`kind.${(item.payload as Point).kind}`)]}
            />
            <Line type="monotone" dataKey="points" stroke="var(--color-accent)" strokeWidth={2} dot={<Dot />} activeDot={{ r: 5 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
        {(['match', 'carryover', 'adjustment'] as const).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: DOT[k].fill }} />
            {t(`kind.${k}`)}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
