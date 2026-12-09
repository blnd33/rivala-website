'use client';
import { useState } from 'react';
import { Archive, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { formatDate } from '@/lib/format';
import type { AdminSeason, SeasonStatus } from './admin-types';
import { Table, Td, Th } from './ui';
import { useAction } from './use-action';

/** Season bounds are whole days in UTC; show those days, not the local time they fall on. */
const UTC_DAY = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' } as const;
const STATUS_TONE = { DRAFT: 'neutral', ACTIVE: 'success', CLOSED: 'away', ARCHIVED: 'neutral' } as const;
const RESET_LABEL = { soft: 'Soft reset', hard: 'Hard reset', none: 'No reset' } as const;

type Transition = { action: 'activate' | 'close' | 'archive'; label: string; icon: typeof Play; title: (s: AdminSeason) => string; message: (s: AdminSeason) => string };

/** The one move each state allows: draft → active → closed → archived. */
export const TRANSITIONS: Record<SeasonStatus, Transition | null> = {
  DRAFT: {
    action: 'activate',
    label: 'Activate',
    icon: Play,
    title: (s) => `Activate ${s.name}?`,
    message: (s) =>
      s.carryover.reset === 'none'
        ? 'Rankings start from the last season’s points unchanged. Approved matches count towards this season from now on.'
        : s.carryover.reset === 'hard'
          ? 'Every ranking starts again from the sport’s starting points. Approved matches count towards this season from now on.'
          : `Each ranking keeps ${s.carryover.carryoverPercent}% of its distance from the starting points (200 above the start becomes ${Math.round(2 * s.carryover.carryoverPercent)} above). Approved matches count towards this season from now on.`,
  },
  ACTIVE: {
    action: 'close',
    label: 'Close',
    icon: Square,
    title: (s) => `Close ${s.name}?`,
    message: () => 'Final tables are frozen and stay public. No more matches count towards this season. Activate the next season to start ranking again.',
  },
  CLOSED: {
    action: 'archive',
    label: 'Archive',
    icon: Archive,
    title: (s) => `Archive ${s.name}?`,
    message: () => 'The season leaves the public season picker. Its tables and history stay in the database.',
  },
  ARCHIVED: null,
};

export function SeasonsManager({ seasons }: { seasons: AdminSeason[] }) {
  const [editing, setEditing] = useState<AdminSeason | 'new' | null>(null);
  const [moving, setMoving] = useState<AdminSeason | null>(null);
  const [removing, setRemoving] = useState<AdminSeason | null>(null);
  const move = useAction();
  const remove = useAction();
  const transition = moving ? TRANSITIONS[moving.status] : null;

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden /> New season
        </Button>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>Season</Th>
            <Th>Dates</Th>
            <Th>Status</Th>
            <Th>Carry-over</Th>
            <Th className="text-right">Matches</Th>
            <Th className="text-right">Rankings</Th>
            <Th className="w-40">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {seasons.map((s) => {
            const next = TRANSITIONS[s.status];
            const Icon = next?.icon;
            return (
              <tr key={s.id} data-testid={`season-${s.slug}`}>
                <Td>
                  <span className="block font-semibold">{s.name}</span>
                  <span className="block text-xs text-muted">{s.slug}</span>
                </Td>
                <Td className="whitespace-nowrap text-muted">
                  {formatDate(s.startsAt, 'en', UTC_DAY)} – {formatDate(s.endsAt, 'en', UTC_DAY)}
                </Td>
                <Td>
                  <Badge tone={STATUS_TONE[s.status]}>{s.status.toLowerCase()}</Badge>
                </Td>
                <Td className="text-muted">
                  {RESET_LABEL[s.carryover.reset]}
                  {s.carryover.reset === 'soft' ? ` · ${s.carryover.carryoverPercent}%` : ''}
                </Td>
                <Td className="text-right tabular">{s.matches}</Td>
                <Td className="text-right tabular">{s.rankings}</Td>
                <Td>
                  <span className="flex items-center justify-end gap-1">
                    {next && Icon ? (
                      <Button size="sm" variant={next.action === 'activate' ? 'primary' : 'outline'} onClick={() => setMoving(s)}>
                        <Icon className="size-3.5" aria-hidden /> {next.label}
                      </Button>
                    ) : null}
                    {s.status !== 'ARCHIVED' ? (
                      <IconButton label={`Edit ${s.name}`} onClick={() => setEditing(s)}>
                        <Pencil className="size-4" />
                      </IconButton>
                    ) : null}
                    {s.status === 'DRAFT' ? (
                      <IconButton label={`Delete ${s.name}`} onClick={() => setRemoving(s)} className="hover:text-danger">
                        <Trash2 className="size-4" />
                      </IconButton>
                    ) : null}
                  </span>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>

      {editing ? <SeasonForm key={editing === 'new' ? 'new' : editing.id} season={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={Boolean(moving && transition)}
        title={moving && transition ? transition.title(moving) : ''}
        message={moving && transition ? transition.message(moving) : ''}
        confirmLabel={transition?.label ?? 'Confirm'}
        destructive={transition?.action !== 'activate'}
        loading={move.pending}
        onCancel={() => setMoving(null)}
        onConfirm={async () => {
          if (moving && transition) await move.run(() => apiSend('POST', `/admin/seasons/${moving.id}/${transition.action}`), `${moving.name}: ${transition.label.toLowerCase()}d`);
          setMoving(null);
        }}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Delete ${removing?.name ?? 'season'}?`}
        message="The draft is removed. Only seasons that never started can be deleted."
        confirmLabel="Delete season"
        destructive
        loading={remove.pending}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) await remove.run(() => apiSend('DELETE', `/admin/seasons/${removing.id}`), `${removing.name} deleted`);
          setRemoving(null);
        }}
      />
    </>
  );
}

const day = (iso: string) => iso.slice(0, 10);
/** A season runs from the start of its first day to the end of its last, in UTC. */
const dayBounds = (start: string, end: string) => ({ startsAt: `${start}T00:00:00.000Z`, endsAt: `${end}T23:59:59.000Z` });

function SeasonForm({ season, onClose }: { season: AdminSeason | null; onClose: () => void }) {
  const { run, pending, fieldErrors } = useAction();
  // Once a season has started, only its name can change: its dates and carry-over already shaped the tables.
  const nameOnly = season !== null && season.status !== 'DRAFT';
  const [reset, setReset] = useState(season?.carryover.reset ?? 'soft');
  const [slug, setSlug] = useState(season?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(season));

  async function submit(form: HTMLFormElement) {
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const carryover = { reset: f.reset as 'soft' | 'hard' | 'none', carryoverPercent: Number(f.carryoverPercent ?? 50) };
    const done = season
      ? await run(
          () =>
            apiSend(
              'PATCH',
              `/admin/seasons/${season.id}`,
              nameOnly ? { name: f.name } : { name: f.name, ...dayBounds(f.startsAt, f.endsAt), carryover },
            ),
          `${f.name} saved`,
        )
      : await run(() => apiSend('POST', '/admin/seasons', { name: f.name, slug, ...dayBounds(f.startsAt, f.endsAt), carryover }), `${f.name} created as a draft`);
    if (done) onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={season ? `Edit ${season.name}` : 'New season'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="season-form" loading={pending}>
            {season ? 'Save' : 'Create draft'}
          </Button>
        </>
      }
    >
      <form
        id="season-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <Field label="Name" htmlFor="season-name" error={fieldErrors.name}>
          <Input
            id="season-name"
            name="name"
            required
            minLength={2}
            maxLength={60}
            defaultValue={season?.name}
            onChange={(e) => {
              if (!slugTouched)
                setSlug(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, ''),
                );
            }}
          />
        </Field>
        {season ? null : (
          <Field label="Slug" htmlFor="season-slug" error={fieldErrors.slug} hint="Used in links such as /rankings?season=…">
            <Input
              id="season-slug"
              value={slug}
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
            />
          </Field>
        )}
        {nameOnly ? (
          <p className="rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm text-muted">
            This season has started, so its dates and carry-over are fixed. Only the name can change.
          </p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Starts" htmlFor="season-start" error={fieldErrors.startsAt}>
                <Input id="season-start" name="startsAt" type="date" required defaultValue={season ? day(season.startsAt) : undefined} />
              </Field>
              <Field label="Ends" htmlFor="season-end" error={fieldErrors.endsAt}>
                <Input id="season-end" name="endsAt" type="date" required defaultValue={season ? day(season.endsAt) : undefined} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Carry-over"
                htmlFor="season-reset"
                hint={
                  reset === 'soft'
                    ? 'Each ranking keeps a share of its distance from the starting points.'
                    : reset === 'hard'
                      ? 'Everyone starts from the starting value.'
                      : 'Points carry over unchanged.'
                }
              >
                <Select id="season-reset" name="reset" value={reset} onChange={(e) => setReset(e.target.value as typeof reset)}>
                  <option value="soft">Soft reset</option>
                  <option value="hard">Hard reset</option>
                  <option value="none">No reset</option>
                </Select>
              </Field>
              {reset === 'soft' ? (
                <Field label="Kept (%)" htmlFor="season-pct" error={fieldErrors['carryover.carryoverPercent']} hint="50 keeps half of each ranking’s distance from the start.">
                  <Input id="season-pct" name="carryoverPercent" type="number" min={0} max={100} required defaultValue={season?.carryover.carryoverPercent ?? 50} />
                </Field>
              ) : null}
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
