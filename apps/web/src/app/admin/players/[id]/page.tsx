import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { AdminPlayer, RankingHistoryRow } from '@/components/admin/admin-types';
import { PlayerEditor } from '@/components/admin/player-editor';
import { RankingHistoryTable } from '@/components/admin/ranking-history-table';
import { Forbidden, PageHeader } from '@/components/admin/ui';
import { Avatar } from '@/components/ui/avatar';
import { buttonClass } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { requireAdminModule } from '@/lib/admin.server';
import { ApiError } from '@/lib/api-error';
import { apiGet, apiGetPage } from '@/lib/api.server';
import { formatDate } from '@/lib/format';

export const metadata = { title: 'Player' };

export default async function AdminPlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { allowed, can, flags } = await requireAdminModule('players.write', 'module.players');
  if (!allowed) return <Forbidden />;
  const { id } = await params;
  let player: AdminPlayer;
  try {
    player = await apiGet<AdminPlayer>(`/admin/players/${id}`);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  }
  const canRank = can('rankings.write') && Boolean(flags['module.rankings']);
  const history = canRank ? await apiGetPage<RankingHistoryRow[]>(`/admin/rankings/history?player=${player.rivalaId}&pageSize=20`) : null;

  const facts: [string, string][] = [
    ['Rivala ID', player.rivalaId],
    ['Email', player.private.email ?? '—'],
    ['Phone', player.private.phone ?? '—'],
    ['Date of birth', player.private.dateOfBirth ?? '—'],
    ['City', player.city ?? '—'],
    ['Account', player.private.status === 'SUSPENDED' ? 'Suspended' : player.private.status ? 'Active' : 'No account'],
    ['Joined', formatDate(player.joinedAt, 'en')],
    ['Followers', String(player.followers ?? 0)],
  ];

  return (
    <>
      <Link href="/admin/players" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /> Players
      </Link>
      <PageHeader
        title={player.fullName}
        description={player.headline ?? undefined}
        actions={
          <>
            {player.private.userId && can('users.read') ? (
              <Link href={`/admin/users/${player.private.userId}`} className={buttonClass('outline', 'md')}>
                User account
              </Link>
            ) : null}
            <a href={`/players/${player.handle}`} target="_blank" rel="noreferrer" className={buttonClass('outline', 'md')}>
              Public profile <ExternalLink className="size-4" aria-hidden />
            </a>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-6 lg:col-span-5" aria-label="Record">
          <div className="rounded-lg border border-line bg-surface p-5">
            <div className="mb-4 flex items-center gap-3">
              <Avatar name={player.fullName} src={player.avatarUrl} size="md" />
              <span className="text-sm text-muted">@{player.handle}</span>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              {facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd className="min-w-0 truncate tabular">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="rounded-lg border border-line bg-surface p-5">
            <h2 className="mb-3 font-display text-xl font-bold uppercase">Sports & teams</h2>
            {player.sports.length === 0 ? (
              <p className="text-sm text-muted">No sports registered.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {player.sports.map((s) => (
                  <li key={s.sport.slug} className="flex items-center justify-between gap-3">
                    <span>
                      {s.sport.name}
                      {s.isPrimary ? <span className="text-muted"> · primary</span> : null}
                    </span>
                    {canRank && s.sport.type !== 'TEAM' ? (
                      <Link href={`/admin/rankings?sport=${s.sport.slug}&q=${player.rivalaId}`} className="text-xs font-semibold text-accent-text hover:underline">
                        Adjust points
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {player.teams.filter((t) => !t.leftAt).length ? (
              <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
                {player.teams
                  .filter((t) => !t.leftAt)
                  .map((t) => (
                    <li key={t.team.slug}>
                      {t.team.name} <span className="text-muted">· {t.sport.name} · {t.role.replace('_', ' ').toLowerCase()}</span>
                    </li>
                  ))}
              </ul>
            ) : null}
          </div>
        </section>
        <div className="lg:col-span-7">
          <PlayerEditor player={player} />
        </div>
      </div>
      {history ? (
        <section className="mt-10" aria-labelledby="history-title">
          <h2 id="history-title" className="mb-3 font-display text-2xl font-bold uppercase">
            Ranking history
          </h2>
          {history.data.length === 0 ? <EmptyState message="No ranking changes yet." /> : <RankingHistoryTable rows={history.data} showSubject={false} />}
        </section>
      ) : null}
    </>
  );
}
