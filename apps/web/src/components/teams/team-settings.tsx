'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { teamUpdateSchema } from '@rivala/shared';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { useApiError } from '@/lib/use-api-error';

type City = { id: string; name: string };

/** Name, city and description; captains (and admins) also get the archive button. */
export function TeamSettings({
  team,
  cities,
  canArchive,
}: {
  team: { id: string; name: string; cityId: string | null; description: string | null };
  cities: City[];
  canArchive: boolean;
}) {
  const t = useTranslations('teams');
  const tc = useTranslations('common');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const parsed = teamUpdateSchema.safeParse({
      name: String(f.get('name') ?? '').trim(),
      cityId: String(f.get('cityId') ?? '') || null,
      description: String(f.get('description') ?? '').trim() || null,
    });
    if (!parsed.success) {
      setError(t('nameInvalid'));
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await apiSend('PATCH', `/teams/${team.id}`, parsed.data);
      toast.success(t('saved'));
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setSaving(false);
    }
  }

  async function archive() {
    setBusy(true);
    try {
      await apiSend('DELETE', `/teams/${team.id}`);
      toast.success(t('archived'));
      router.push('/account/teams');
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
      setBusy(false);
    }
  }

  return (
    <>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('name')} htmlFor="team-name" error={error ?? undefined}>
            <Input id="team-name" name="name" defaultValue={team.name} maxLength={60} invalid={Boolean(error)} />
          </Field>
          <Field label={t('city')} htmlFor="team-city">
            <Select id="team-city" name="cityId" defaultValue={team.cityId ?? ''}>
              <option value="">{t('noCity')}</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={t('description')} htmlFor="team-description" hint={tc('optional')}>
          <Textarea id="team-description" name="description" defaultValue={team.description ?? ''} maxLength={1000} rows={4} />
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="submit" loading={saving}>
            {saving ? tc('saving') : tc('save')}
          </Button>
          {canArchive ? (
            <Button variant="ghost" className="text-danger" onClick={() => setArchiving(true)} data-testid="archive-team">
              {t('archive')}
            </Button>
          ) : null}
        </div>
      </form>
      <ConfirmDialog
        open={archiving}
        title={t('archiveTitle', { team: team.name })}
        message={t('archiveBody')}
        confirmLabel={t('archive')}
        cancelLabel={tc('cancel')}
        destructive
        loading={busy}
        onCancel={() => setArchiving(false)}
        onConfirm={archive}
      />
    </>
  );
}
