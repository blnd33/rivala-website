'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { TeamInvitationDto } from '@rivala/shared';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { formatDate } from '@/lib/format';
import { useApiError } from '@/lib/use-api-error';

/**
 * Open offers seen from one side:
 * - `received`: invitations to the viewer (accept / decline),
 * - `sent`: the viewer's own requests (withdraw),
 * - `inbox`: offers on a team the viewer manages (answer requests, withdraw invitations).
 */
export function InvitationList({ items, view, emptyLabel }: { items: TeamInvitationDto[]; view: 'received' | 'sent' | 'inbox'; emptyLabel: string }) {
  const t = useTranslations('teams');
  const locale = useLocale();
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function act(id: string, action: 'accept' | 'reject' | 'cancel') {
    setBusy(id + action);
    try {
      await apiSend('POST', `/team-invitations/${id}/${action}`);
      toast.success(t(`offer.done.${action}`));
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  if (items.length === 0) return <EmptyState message={emptyLabel} className="py-8" />;
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => {
        const showPlayer = view === 'inbox';
        const name = showPlayer ? i.player.fullName : i.team.name;
        const image = showPlayer ? i.player.avatarUrl : i.team.logoUrl;
        const href = showPlayer ? `/players/${i.player.handle}` : `/teams/${i.team.slug}`;
        const answer = (view === 'received' && i.kind === 'INVITE') || (view === 'inbox' && i.kind === 'REQUEST');
        return (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
            <Avatar name={name} src={image} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-fg">
                <Link href={href} className="hover:underline">
                  {name}
                </Link>
              </p>
              <p className="truncate text-xs text-muted">
                {[t(`offer.kind.${i.kind}`), showPlayer ? i.team.name : i.team.sport.name, t('offer.expires', { date: formatDate(i.expiresAt, locale) })]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {i.message ? (
                <p dir="auto" className="mt-1 text-sm text-fg/90">
                  “{i.message}”
                </p>
              ) : null}
            </div>
            <div className="flex gap-2">
              {answer ? (
                <>
                  <Button size="sm" onClick={() => act(i.id, 'accept')} loading={busy === i.id + 'accept'} disabled={busy !== null}>
                    {t('offer.accept')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => act(i.id, 'reject')} loading={busy === i.id + 'reject'} disabled={busy !== null}>
                    {t('offer.decline')}
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={() => act(i.id, 'cancel')} loading={busy === i.id + 'cancel'} disabled={busy !== null}>
                  {t('offer.withdraw')}
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
