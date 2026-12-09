'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { teamCreateSchema } from '@rivala/shared';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { useApiError } from '@/lib/use-api-error';

/** Creates a team in one of the creator's team sports; the creator becomes its captain. */
export function NewTeamForm({ sports, cities, defaultCityId }: { sports: { id: string; name: string }[]; cities: { id: string; name: string }[]; defaultCityId: string | null }) {
  const t = useTranslations('teams');
  const tc = useTranslations('common');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const parsed = teamCreateSchema.safeParse({
      name: String(f.get('name') ?? '').trim(),
      sportId: String(f.get('sportId') ?? ''),
      cityId: String(f.get('cityId') ?? '') || null,
      description: String(f.get('description') ?? '').trim() || null,
    });
    if (!parsed.success) {
      const out: Record<string, string> = {};
      for (const issue of parsed.error.issues) out[String(issue.path[0])] ??= issue.path[0] === 'sportId' ? t('chooseSport') : t('nameInvalid');
      setErrors(out);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const team = await apiSend<{ slug: string }>('POST', '/teams', parsed.data);
      toast.success(t('created'));
      router.push(`/teams/${team.slug}/manage`);
      router.refresh();
    } catch (err) {
      toast.error(apiError(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <Field label={t('name')} htmlFor="new-name" error={errors.name}>
        <Input id="new-name" name="name" maxLength={60} invalid={Boolean(errors.name)} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('sport')} htmlFor="new-sport" error={errors.sportId}>
          <Select id="new-sport" name="sportId" defaultValue={sports.length === 1 ? sports[0].id : ''} invalid={Boolean(errors.sportId)}>
            <option value="">{t('chooseSport')}</option>
            {sports.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('city')} htmlFor="new-city">
          <Select id="new-city" name="cityId" defaultValue={defaultCityId ?? ''}>
            <option value="">{t('noCity')}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label={t('description')} htmlFor="new-description" hint={tc('optional')}>
        <Textarea id="new-description" name="description" maxLength={1000} rows={4} />
      </Field>
      <Button type="submit" loading={saving}>
        {t('create')}
      </Button>
    </form>
  );
}
