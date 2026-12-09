'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Crown, Pencil, Shield, UserMinus } from 'lucide-react';
import type { TeamMemberDto, TeamRoleKey } from '@rivala/shared';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { useApiError } from '@/lib/use-api-error';

const ROLE_ORDER: Record<TeamRoleKey, number> = { CAPTAIN: 0, VICE_CAPTAIN: 1, MEMBER: 2 };

/** Captain first, then vice-captains, then members by shirt number (no number last), then name. */
export function sortRoster(members: TeamMemberDto[]) {
  return [...members].sort(
    (a, b) =>
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      (a.number ?? 1000) - (b.number ?? 1000) ||
      a.player.fullName.localeCompare(b.player.fullName),
  );
}

export type RosterManage = {
  teamId: string;
  /** Captain-only actions: roles and hand-over. Admins with teams.write count as captain here. */
  captain: boolean;
  /** Rivala ID of the viewer, so they cannot remove themselves (they leave instead). */
  selfRivalaId: string | null;
};

type Pending = { kind: 'remove' | 'captain'; member: TeamMemberDto } | null;

/** The team's current players. With `manage`, rows get the actions the viewer's role allows. */
export function Roster({ members, manage, linkPlayers }: { members: TeamMemberDto[]; manage?: RosterManage; linkPlayers: boolean }) {
  const t = useTranslations('teams');
  const tc = useTranslations('common');
  const tp = useTranslations('players');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [editing, setEditing] = useState<TeamMemberDto | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      setEditing(null);
      setPending(null);
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  function saveEdit(form: FormData) {
    if (!manage || !editing) return;
    const raw = String(form.get('number') ?? '').trim();
    const number = raw === '' ? null : Number(raw);
    if (number !== null && (!Number.isInteger(number) || number < 0 || number > 99)) {
      toast.error(t('numberRange'));
      return;
    }
    const position = String(form.get('position') ?? '').trim() || null;
    void run(() => apiSend('PATCH', `/teams/${manage.teamId}/members/${editing.id}`, { number, position }), t('memberSaved'));
  }

  return (
    <>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {sortRoster(members).map((m) => {
          const self = manage?.selfRivalaId === m.player.rivalaId;
          const name = linkPlayers ? (
            <Link href={`/players/${m.player.handle}`} className="hover:underline">
              {m.player.fullName}
            </Link>
          ) : (
            m.player.fullName
          );
          return (
            <li key={m.id} className="flex items-center gap-3 px-4 py-3" data-testid="roster-row">
              <span className="w-8 text-center font-display text-2xl font-bold tabular text-muted">{m.number ?? '–'}</span>
              <Avatar name={m.player.fullName} src={m.player.avatarUrl} size="sm" side={m.role === 'CAPTAIN' ? 'home' : undefined} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-fg">{name}</p>
                <p className="truncate text-xs text-muted">{[m.position, m.player.city].filter(Boolean).join(' · ') || ' '}</p>
              </div>
              {m.role !== 'MEMBER' ? <Badge tone={m.role === 'CAPTAIN' ? 'accent' : 'away'}>{tp(`role.${m.role}`)}</Badge> : null}
              {manage ? (
                <div className="flex shrink-0 items-center" data-testid="member-actions">
                  <IconButton label={t('editMember', { name: m.player.fullName })} onClick={() => setEditing(m)}>
                    <Pencil className="size-4" aria-hidden />
                  </IconButton>
                  {manage.captain && m.role !== 'CAPTAIN' ? (
                    <>
                      <IconButton
                        label={m.role === 'VICE_CAPTAIN' ? t('makeMember') : t('makeVice')}
                        onClick={() =>
                          run(
                            () => apiSend('PATCH', `/teams/${manage.teamId}/members/${m.id}`, { role: m.role === 'VICE_CAPTAIN' ? 'MEMBER' : 'VICE_CAPTAIN' }),
                            t('memberSaved'),
                          )
                        }
                      >
                        <Shield className="size-4" aria-hidden />
                      </IconButton>
                      <IconButton label={t('handOver', { name: m.player.fullName })} onClick={() => setPending({ kind: 'captain', member: m })}>
                        <Crown className="size-4" aria-hidden />
                      </IconButton>
                    </>
                  ) : null}
                  {m.role !== 'CAPTAIN' && !self && (manage.captain || m.role === 'MEMBER') ? (
                    <IconButton label={t('remove', { name: m.player.fullName })} onClick={() => setPending({ kind: 'remove', member: m })}>
                      <UserMinus className="size-4" aria-hidden />
                    </IconButton>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={t('editMember', { name: editing?.player.fullName ?? '' })} closeLabel={tc('close')}>
        {editing ? (
          <form action={saveEdit} className="space-y-4">
            <Field label={t('number')} htmlFor="member-number" hint={t('numberRange')}>
              <Input id="member-number" name="number" type="number" min={0} max={99} defaultValue={editing.number ?? ''} dir="ltr" />
            </Field>
            <Field label={t('position')} htmlFor="member-position">
              <Input id="member-position" name="position" maxLength={40} defaultValue={editing.position ?? ''} />
            </Field>
            <Button type="submit" loading={busy}>
              {tc('save')}
            </Button>
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={pending !== null}
        title={pending?.kind === 'captain' ? t('handOverTitle') : t('removeTitle')}
        message={t(pending?.kind === 'captain' ? 'handOverBody' : 'removeBody', { name: pending?.member.player.fullName ?? '' })}
        confirmLabel={pending?.kind === 'captain' ? t('handOverConfirm') : t('removeConfirm')}
        cancelLabel={tc('cancel')}
        destructive={pending?.kind === 'remove'}
        loading={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (!manage || !pending) return;
          const { kind, member } = pending;
          void run(
            () =>
              kind === 'captain'
                ? apiSend('POST', `/teams/${manage.teamId}/captain`, { memberId: member.id })
                : apiSend('DELETE', `/teams/${manage.teamId}/members/${member.id}`),
            kind === 'captain' ? t('handedOver') : t('removed'),
          );
        }}
      />
    </>
  );
}
