'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { UserPlus } from 'lucide-react';
import type { PlayerCardDto } from '@rivala/shared';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiFetch, apiSend } from '@/lib/api.client';
import { useApiError } from '@/lib/use-api-error';

/** Finds players registered in the team's sport by name or Rivala ID and sends one an invitation. */
export function InviteDialog({ teamId, sport, excludeRivalaIds }: { teamId: string; sport: { slug: string; name: string }; excludeRivalaIds: string[] }) {
  const t = useTranslations('teams');
  const tc = useTranslations('common');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<PlayerCardDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState<string | null>(null);

  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ sport: sport.slug, q: q.trim(), pageSize: '8' });
        const res = await apiFetch<PlayerCardDto[]>(`/players?${qs}`);
        setResults(res.data.filter((p) => !excludeRivalaIds.includes(p.rivalaId)));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q, open, sport.slug, excludeRivalaIds]);

  async function invite(rivalaId: string) {
    setSending(rivalaId);
    try {
      await apiSend('POST', `/teams/${teamId}/invitations`, { rivalaId, ...(message.trim() ? { message: message.trim() } : {}) });
      toast.success(t('invited'));
      setOpen(false);
      setQ('');
      setMessage('');
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setSending(null);
    }
  }

  const typedId = /^RVL-\d{6,}$/i.test(q.trim()) ? q.trim().toUpperCase() : null;

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus className="size-4" aria-hidden />
        {t('invite')}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('inviteTitle')} closeLabel={tc('close')}>
        <div className="space-y-4">
          <Field label={t('inviteSearch', { sport: sport.name })} htmlFor="invite-q" hint={t('inviteHint')}>
            <Input id="invite-q" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" autoFocus />
          </Field>
          <Field label={t('inviteMessage')} htmlFor="invite-message" hint={tc('optional')}>
            <Textarea id="invite-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={280} rows={2} />
          </Field>
          <ul className="divide-y divide-line" aria-busy={loading}>
            {results.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={p.fullName} src={p.avatarUrl} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-fg">{p.fullName}</p>
                  <p className="text-xs text-muted" dir="ltr">
                    {p.rivalaId}
                    {p.city ? ` · ${p.city}` : ''}
                  </p>
                </div>
                <Button size="sm" onClick={() => invite(p.rivalaId)} loading={sending === p.rivalaId} disabled={sending !== null}>
                  {t('inviteOne')}
                </Button>
              </li>
            ))}
          </ul>
          {!loading && q.trim().length >= 2 && results.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
              <span>{t('inviteNone', { sport: sport.name })}</span>
              {typedId ? (
                <Button size="sm" variant="outline" onClick={() => invite(typedId)} loading={sending === typedId}>
                  {t('inviteById', { id: typedId })}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
