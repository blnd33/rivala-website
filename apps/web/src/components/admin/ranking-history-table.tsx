import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/format';
import type { RankingHistoryRow } from './admin-types';
import { Table, Td, Th } from './ui';

const KIND = { match: ['Match', 'neutral'], carryover: ['Carry-over', 'away'], adjustment: ['Adjustment', 'gold'] } as const;

/** Every change to a ranking: approved results, season carry-over and manual adjustments. */
export function RankingHistoryTable({ rows, showSubject = true }: { rows: RankingHistoryRow[]; showSubject?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>When</Th>
          {showSubject ? <Th>Player / team</Th> : null}
          <Th>Sport · season</Th>
          <Th>Change</Th>
          <Th className="text-right">Points</Th>
          <Th className="text-right">Position</Th>
          <Th>Reason</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const delta = r.pointsAfter - r.pointsBefore;
          const [label, tone] = KIND[r.kind];
          return (
            <tr key={r.id}>
              <Td className="whitespace-nowrap text-muted">{formatDateTime(r.at, 'en')}</Td>
              {showSubject ? (
                <Td>
                  {r.player ? (
                    <Link href={`/players/${r.player.handle}`} className="font-semibold hover:underline">
                      {r.player.fullName}
                    </Link>
                  ) : r.team ? (
                    <Link href={`/teams/${r.team.slug}`} className="font-semibold hover:underline">
                      {r.team.name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </Td>
              ) : null}
              <Td className="text-muted">
                {r.sport ?? '—'} · {r.season}
              </Td>
              <Td>
                <Badge tone={tone}>{label}</Badge>
              </Td>
              <Td className="whitespace-nowrap text-right tabular">
                {r.pointsBefore} → <strong>{r.pointsAfter}</strong>{' '}
                <span className={delta > 0 ? 'text-success' : delta < 0 ? 'text-danger' : 'text-muted'}>
                  ({delta > 0 ? '+' : ''}
                  {delta})
                </span>
              </Td>
              <Td className="whitespace-nowrap text-right tabular text-muted">
                {r.positionBefore ?? '–'} → {r.positionAfter ?? '–'}
              </Td>
              <Td className="max-w-72 text-muted">
                <span className="line-clamp-2">{r.kind === 'match' ? 'Approved result' : r.reason}</span>
                {r.actor ? <span className="block text-xs">by @{r.actor}</span> : null}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
