'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Archive } from 'lucide-react';
import type { TeamDto } from '@rivala/shared';
import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { useApiError } from '@/lib/use-api-error';

type Viewer = Pick<TeamDto, 'id' | 'slug' | 'name' | 'archived' | 'viewer'>;

/**
 * What the visitor can do on a team page: ask to join, answer or withdraw an open offer, leave,
 * or manage. An archived team shows only a notice.
 */
export function TeamActions({ team, signedIn }: { team: Viewer; signedIn: boolean }) {
  const t = useTranslations('teams');
  const tc = useTranslations('common');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const v = team.viewer;

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      setAsking(false);
      setLeaving(false);
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (team.archived) {
    return (
      <p role="status" className="inline-flex items-center gap-2 rounded-md border border-cream/25 px-3 py-2 text-sm text-cream/85">
        <Archive className="size-4" aria-hidden />
        {t('archivedNotice')}
      </p>
    );
  }

  if (!signedIn) {
    return (
      <ButtonLink href={`/login?next=${encodeURIComponent(`/teams/${team.slug}`)}`} variant="on-photo" size="sm">
        {t('signInToJoin')}
      </ButtonLink>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {v.canManage ? (
        <ButtonLink href={`/teams/${team.slug}/manage`} size="sm">
          {t('manage')}
        </ButtonLink>
      ) : null}
      {v.role ? (
        <Button variant="on-photo" size="sm" onClick={() => setLeaving(true)}>
          {t('leave')}
        </Button>
      ) : v.pending?.kind === 'INVITE' ? (
        <>
          <span className="text-sm text-cream/85">{t('invitedYou')}</span>
          <Button size="sm" loading={busy} onClick={() => run(() => apiSend('POST', `/team-invitations/${v.pending!.id}/accept`), t('offer.done.accept'))}>
            {t('offer.accept')}
          </Button>
          <Button variant="on-photo" size="sm" disabled={busy} onClick={() => run(() => apiSend('POST', `/team-invitations/${v.pending!.id}/reject`), t('offer.done.reject'))}>
            {t('offer.decline')}
          </Button>
        </>
      ) : v.pending?.kind === 'REQUEST' ? (
        <>
          <span className="text-sm text-cream/85">{t('requestSent')}</span>
          <Button variant="on-photo" size="sm" loading={busy} onClick={() => run(() => apiSend('POST', `/team-invitations/${v.pending!.id}/cancel`), t('offer.done.cancel'))}>
            {t('offer.withdraw')}
          </Button>
        </>
      ) : v.canRequest ? (
        <Button size="sm" onClick={() => setAsking(true)} data-testid="join-button">
          {t('askToJoin')}
        </Button>
      ) : null}

      <Modal open={asking} onClose={() => setAsking(false)} title={t('askTitle', { team: team.name })} closeLabel={tc('close')}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => apiSend('POST', `/teams/${team.id}/requests`, message.trim() ? { message: message.trim() } : {}), t('requestDone'));
          }}
        >
          <Field label={t('askMessage')} htmlFor="ask-message" hint={tc('optional')}>
            <Textarea id="ask-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={280} rows={3} />
          </Field>
          <Button type="submit" loading={busy}>
            {t('sendRequest')}
          </Button>
        </form>
      </Modal>
      <ConfirmDialog
        open={leaving}
        title={t('leaveTitle', { team: team.name })}
        message={v.isCaptain ? t('leaveCaptainBody') : t('leaveBody')}
        confirmLabel={t('leave')}
        cancelLabel={tc('cancel')}
        destructive
        loading={busy}
        onCancel={() => setLeaving(false)}
        onConfirm={() => run(() => apiSend('POST', `/teams/${team.id}/leave`), t('left'))}
      />
    </div>
  );
}
