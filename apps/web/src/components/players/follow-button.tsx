'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { UserCheck, UserPlus } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { useApiError } from '@/lib/use-api-error';

export function FollowButton({ handle, following, signedIn }: { handle: string; following: boolean; signedIn: boolean }) {
  const t = useTranslations('players');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [on, setOn] = useState(following);
  const [busy, setBusy] = useState(false);

  if (!signedIn) {
    return (
      <ButtonLink href={`/login?next=${encodeURIComponent(`/players/${handle}`)}`} variant="on-photo" size="sm">
        <UserPlus className="size-4" aria-hidden />
        {t('follow')}
      </ButtonLink>
    );
  }

  async function toggle() {
    setBusy(true);
    try {
      await apiSend(on ? 'DELETE' : 'POST', `/players/${handle}/follow`);
      setOn(!on);
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant={on ? 'on-photo' : 'primary'} size="sm" onClick={toggle} loading={busy} aria-pressed={on}>
      {on ? <UserCheck className="size-4" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
      {on ? t('following') : t('follow')}
    </Button>
  );
}
