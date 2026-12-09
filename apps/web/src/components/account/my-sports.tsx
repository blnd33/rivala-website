'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Check, Star } from 'lucide-react';
import type { OwnSportDto, SportWithFieldsDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { RegistrationFields } from '@/components/forms/registration-fields';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { cn } from '@/lib/cn';
import { useApiError } from '@/lib/use-api-error';

/**
 * Every enabled sport, each either joined (answers shown, edit / make primary / leave) or open to
 * join (its questions appear when the player picks it). Used by onboarding and account settings.
 */
export function MySports({ sports, mine }: { sports: SportWithFieldsDto[]; mine: OwnSportDto[] }) {
  const t = useTranslations('sports');
  const tc = useTranslations('common');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<SportWithFieldsDto | null>(null);
  const [busy, setBusy] = useState(false);
  const joined = new Map(mine.map((m) => [m.sport.id, m]));

  async function save(sport: SportWithFieldsDto, answers: Record<string, string | number>) {
    await apiSend('PUT', `/me/sports/${sport.id}`, { details: answers });
    toast.success(t('saved', { sport: sport.name }));
    setOpen(null);
    router.refresh();
  }

  async function primary(sport: SportWithFieldsDto) {
    try {
      await apiSend('POST', `/me/sports/${sport.id}/primary`);
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
    }
  }

  async function leave() {
    if (!leaving) return;
    setBusy(true);
    try {
      await apiSend('DELETE', `/me/sports/${leaving.id}`);
      toast.success(t('left', { sport: leaving.name }));
      setLeaving(null);
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ul className="grid gap-4 md:grid-cols-2">
        {sports.map((sport) => {
          const mineRow = joined.get(sport.id);
          const editing = open === sport.id;
          return (
            <li key={sport.id} className={cn(editing && 'md:col-span-2')}>
              <Card className={cn('p-5', mineRow && 'border-accent/50')}>
                <div className="flex items-start gap-4">
                  <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-md', mineRow ? 'bg-accent text-white' : 'bg-surface-raised text-muted')}>
                    <SportIcon icon={sport.icon} className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-display text-xl font-bold uppercase leading-tight text-fg">
                      {sport.name}
                      {mineRow?.isPrimary ? <Badge tone="gold">{t('primary')}</Badge> : null}
                      {mineRow && !mineRow.complete ? (
                        <Badge tone="danger">
                          <AlertTriangle className="size-3" aria-hidden />
                          {t('incomplete')}
                        </Badge>
                      ) : null}
                    </p>
                    {mineRow && mineRow.details.length > 0 ? (
                      <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        {mineRow.details.map((d) => (
                          <div key={d.key} className="flex gap-1.5">
                            <dt className="text-muted">{d.label}</dt>
                            <dd dir="auto" className="font-medium text-fg">{d.value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p dir="auto" className="mt-1 line-clamp-2 text-sm text-muted">{sport.description ?? t(`type.${sport.type}`)}</p>
                    )}
                  </div>
                </div>

                {editing ? (
                  <div className="mt-5 border-t border-line pt-5">
                    <RegistrationFields
                      idPrefix={sport.slug}
                      fields={sport.registrationFields}
                      initial={mineRow?.answers}
                      submitLabel={mineRow ? tc('save') : t('join', { sport: sport.name })}
                      onSubmit={(answers) => save(sport, answers)}
                    />
                    <Button variant="ghost" size="sm" className="mt-2" onClick={() => setOpen(null)}>
                      {tc('cancel')}
                    </Button>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {mineRow ? (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setOpen(sport.id)}>
                          {t('editAnswers')}
                        </Button>
                        {!mineRow.isPrimary ? (
                          <Button variant="ghost" size="sm" onClick={() => primary(sport)}>
                            <Star className="size-4" aria-hidden />
                            {t('makePrimary')}
                          </Button>
                        ) : null}
                        <Button variant="ghost" size="sm" onClick={() => setLeaving(sport)}>
                          {t('leave')}
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" onClick={() => setOpen(sport.id)}>
                        <Check className="size-4" aria-hidden />
                        {t('pick')}
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={leaving !== null}
        title={t('leaveTitle', { sport: leaving?.name ?? '' })}
        message={t('leaveBody')}
        confirmLabel={t('leave')}
        cancelLabel={tc('cancel')}
        destructive
        loading={busy}
        onConfirm={leave}
        onCancel={() => setLeaving(null)}
      />
    </>
  );
}
