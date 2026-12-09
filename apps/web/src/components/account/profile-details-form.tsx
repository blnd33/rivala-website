'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { profileUpdateSchema, type OwnProfileDto } from '@rivala/shared';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { apiSend } from '@/lib/api.client';
import { ApiError } from '@/lib/api-error';
import { useApiError } from '@/lib/use-api-error';

type City = { id: string; name: string };

/** Name, headline, bio, city and date of birth. Privacy of city and age lives in its own panel. */
export function ProfileDetailsForm({ profile, cities }: { profile: OwnProfileDto; cities: City[] }) {
  const t = useTranslations('profile');
  const ta = useTranslations('auth');
  const tc = useTranslations('common');
  const toast = useToast();
  const apiError = useApiError();
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (k: string) => String(form.get(k) ?? '').trim();
    const input = {
      fullName: text('fullName'),
      headline: text('headline') || null,
      bio: text('bio') || null,
      cityId: text('cityId') || null,
      dateOfBirth: text('dateOfBirth') || null,
    };
    const parsed = profileUpdateSchema.safeParse(input);
    if (!parsed.success) {
      const out: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        out[key] ??= key === 'fullName' ? ta('validation.fullName') : t('invalid');
      }
      setErrors(out);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await apiSend('PATCH', '/me/profile', parsed.data);
      toast.success(t('saved'));
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INVALID_CITY') setErrors({ cityId: apiError(err) });
      else if (err instanceof ApiError && err.code === 'INVALID_DATE_OF_BIRTH') setErrors({ dateOfBirth: apiError(err) });
      else toast.error(apiError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={ta('fullName')} htmlFor="p-fullName" error={errors.fullName}>
          <Input id="p-fullName" name="fullName" defaultValue={profile.fullName} autoComplete="name" invalid={Boolean(errors.fullName)} />
        </Field>
        <Field label={t('headline')} htmlFor="p-headline" hint={t('headlineHint')}>
          <Input id="p-headline" name="headline" defaultValue={profile.headline ?? ''} maxLength={80} />
        </Field>
        <Field label={ta('city')} htmlFor="p-city" error={errors.cityId}>
          <Select id="p-city" name="cityId" defaultValue={profile.city?.id ?? ''} invalid={Boolean(errors.cityId)}>
            <option value="">{ta('chooseCity')}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={ta('dateOfBirth')} htmlFor="p-dob" error={errors.dateOfBirth} hint={t('dobHint')}>
          <Input id="p-dob" name="dateOfBirth" type="date" dir="ltr" defaultValue={profile.dateOfBirth ?? ''} invalid={Boolean(errors.dateOfBirth)} />
        </Field>
      </div>
      <Field label={t('bio')} htmlFor="p-bio" hint={tc('optional')}>
        <Textarea id="p-bio" name="bio" defaultValue={profile.bio ?? ''} maxLength={500} rows={4} />
      </Field>
      <Button type="submit" loading={saving}>
        {saving ? tc('saving') : tc('save')}
      </Button>
    </form>
  );
}
