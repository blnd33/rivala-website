'use client';
import { useState } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { RankingRowDto } from '@rivala/shared';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { cn } from '@/lib/cn';
import { Table, Td, Th } from './ui';
import { useAction } from './use-action';

export const MIN_REASON = 10;
export const MAX_DELTA = 1000;

type Context = { sport: { id: string; name: string }; season: { id: string; name: string } };
type Subject = { kind: 'player' | 'team'; id: string; name: string; points: number };

/** What an adjustment would leave the subject with, or why it cannot be sent yet. */
export function adjustmentPreview(points: number, deltaText: string, reason: string) {
  const delta = Number(deltaText);
  const problems: { delta?: string; reason?: string } = {};
  if (deltaText.trim() === '' || !Number.isFinite(delta) || delta === 0) problems.delta = 'Enter a change other than 0, such as 25 or -25';
  else if (Math.abs(delta) > MAX_DELTA) problems.delta = `At most ${MAX_DELTA} points at a time`;
  if (reason.trim().length < MIN_REASON) problems.reason = `Give a reason of at least ${MIN_REASON} characters (${reason.trim().length}/${MIN_REASON})`;
  return { delta, after: problems.delta ? null : Math.round(points + delta), problems, ready: !problems.delta && !problems.reason };
}

export function RankingsAdmin({ context, rows, provisional }: { context: Context; rows: RankingRowDto[]; provisional: boolean }) {
  const [adjusting, setAdjusting] = useState<Subject | null>(null);
  const [recomputing, setRecomputing] = useState(false);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {context.sport.name} · {context.season.name}
        </p>
        <Button variant="outline" onClick={() => setRecomputing(true)}>
          <RefreshCw className="size-4" aria-hidden /> Recompute season
        </Button>
      </div>
      {rows.length ? (
      <Table>
        <thead>
          <tr>
            <Th className="w-16">{provisional ? '' : 'Pos'}</Th>
            <Th>Name</Th>
            <Th className="text-right">Played</Th>
            <Th className="text-right">W–D–L</Th>
            <Th className="text-right">Points</Th>
            <Th className="w-32">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const subject: Subject = r.player
              ? { kind: 'player', id: r.player.id, name: r.player.fullName, points: r.points }
              : { kind: 'team', id: r.team!.id, name: r.team!.name, points: r.points };
            return (
              <tr key={subject.id}>
                <Td className="font-display text-xl font-bold tabular">{r.position ?? <span className="text-xs font-semibold uppercase text-muted">Prov.</span>}</Td>
                <Td>
                  <span className="flex items-center gap-3">
                    <Avatar name={subject.name} src={r.player ? r.player.avatarUrl : r.team!.logoUrl} size="xs" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{subject.name}</span>
                      <span className="block truncate text-xs text-muted">{r.player ? r.player.rivalaId : r.team!.city}</span>
                    </span>
                  </span>
                </Td>
                <Td className="text-right tabular text-muted">{r.matches}</Td>
                <Td className="text-right tabular text-muted">
                  {r.wins}–{r.draws}–{r.losses}
                </Td>
                <Td className="text-right font-semibold tabular">{r.points}</Td>
                <Td>
                  <span className="flex justify-end">
                    <Button size="sm" variant="ghost" onClick={() => setAdjusting(subject)}>
                      <SlidersHorizontal className="size-3.5" aria-hidden /> Adjust
                    </Button>
                  </span>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      ) : null}
      {adjusting ? <AdjustDialog key={adjusting.id} context={context} subject={adjusting} onClose={() => setAdjusting(null)} /> : null}
      {recomputing ? <RecomputeDialog context={context} onClose={() => setRecomputing(false)} /> : null}
    </>
  );
}

export function AdjustDialog({ context, subject, onClose }: { context: Context; subject: Subject; onClose: () => void }) {
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const { run, pending, fieldErrors } = useAction();
  const preview = adjustmentPreview(subject.points, delta, reason);

  async function submit() {
    setTried(true);
    if (!preview.ready) return;
    const done = await run(
      () =>
        apiSend('POST', '/admin/rankings/adjustments', {
          sportId: context.sport.id,
          seasonId: context.season.id,
          [subject.kind === 'player' ? 'playerId' : 'teamId']: subject.id,
          pointsDelta: preview.delta,
          reason: reason.trim(),
        }),
      `${subject.name}: ${preview.delta > 0 ? '+' : ''}${preview.delta} points`,
    );
    if (done) onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Adjust ${subject.name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="adjust-form" loading={pending} disabled={tried && !preview.ready}>
            Apply adjustment
          </Button>
        </>
      }
    >
      <form
        id="adjust-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="text-sm text-muted">
          {context.sport.name} · {context.season.name}. The change is kept in the ranking history with your reason, and {subject.kind === 'player' ? 'the player' : 'the team’s captain'} is notified.
        </p>
        <Field label="Points to add (negative to take away)" htmlFor="adjust-delta" error={(tried && preview.problems.delta) || fieldErrors.pointsDelta}>
          <Input
            id="adjust-delta"
            type="number"
            inputMode="numeric"
            step="any"
            min={-MAX_DELTA}
            max={MAX_DELTA}
            value={delta}
            onChange={(e) => setDelta(e.target.value)}
            invalid={tried && Boolean(preview.problems.delta)}
            autoFocus
          />
        </Field>
        <div className="rounded-md border border-line bg-surface-sunken px-4 py-3" aria-live="polite" data-testid="adjust-preview">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Result</p>
          <p className="mt-1 font-display text-2xl font-bold tabular">
            {subject.points} →{' '}
            <span className={cn(preview.after === null ? 'text-muted' : preview.delta > 0 ? 'text-success' : 'text-danger')}>{preview.after ?? '…'}</span>{' '}
            <span className="text-base font-semibold text-muted">points</span>
          </p>
        </div>
        <Field label="Reason" htmlFor="adjust-reason" error={(tried && preview.problems.reason) || fieldErrors.reason} hint={`At least ${MIN_REASON} characters. Shown in the history.`}>
          <Textarea id="adjust-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} invalid={tried && Boolean(preview.problems.reason)} />
        </Field>
      </form>
    </Modal>
  );
}

function RecomputeDialog({ context, onClose }: { context: Context; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const { run, pending } = useAction();
  const short = reason.trim().length < MIN_REASON;

  async function submit() {
    setTried(true);
    if (short) return;
    const done = await run(
      () => apiSend('POST', '/admin/rankings/recompute', { sportId: context.sport.id, seasonId: context.season.id, reason: reason.trim() }),
      `${context.sport.name} · ${context.season.name} recomputed`,
    );
    if (done) onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Recompute ${context.sport.name} for ${context.season.name}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="recompute-form" variant="danger" loading={pending}>
            Recompute {context.sport.name}
          </Button>
        </>
      }
    >
      <form
        id="recompute-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="text-sm text-muted">
          Every {context.sport.name} ranking in {context.season.name} is rebuilt from the season&rsquo;s starting points by replaying each approved result and
          manual adjustment in order, under the current ranking rule. Positions may change. Nobody is notified; open pages reload.
        </p>
        <Field label="Reason" htmlFor="recompute-reason" error={tried && short ? `Give a reason of at least ${MIN_REASON} characters` : undefined}>
          <Textarea id="recompute-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
      </form>
    </Modal>
  );
}
