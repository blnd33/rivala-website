'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { registerSchema } from '@rivala/shared';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { apiFetch, apiSend } from '@/lib/api.client';
import { FormAlert } from './form-alert';
import { safeNext, useAuthErrors, type FieldErrors } from './form-errors';
import { PasswordInput } from './password-input';

type Country = { id: string; name: string; code: string };
type City = { id: string; name: string; countryId: string };

/** `next` is where the visitor was heading; `after` is where a new account lands (defaults to `next`). */
export function RegisterForm({ countries, next, after }: { countries: Country[]; next?: string; after?: string }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const router = useRouter();
  const errors = useAuthErrors();
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [countryId, setCountryId] = useState(countries.length === 1 ? countries[0]!.id : '');
  const [cities, setCities] = useState<City[]>([]);

  useEffect(() => {
    setCities([]);
    if (!countryId) return;
    let cancelled = false;
    apiFetch<City[]>(`/cities?countryId=${countryId}`)
      .then((res) => !cancelled && setCities(res.data))
      .catch(() => !cancelled && setCities([]));
    return () => {
      cancelled = true;
    };
  }, [countryId]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const data = { ...Object.fromEntries(form), locale };
    const parsed = registerSchema.safeParse(data);
    const found: FieldErrors = parsed.success ? {} : errors.fromIssues(parsed.error.issues);
    if (form.get('password') !== form.get('confirmPassword')) found.confirmPassword = t('passwordsDiffer');
    if (!form.get('terms')) found.terms = t('validation.terms');
    setFormError(null);
    setFields(found);
    if (!parsed.success || Object.keys(found).length) return;

    setLoading(true);
    try {
      await apiSend('POST', '/auth/register', { ...parsed.data, dateOfBirth: form.get('dateOfBirth') });
      router.push(safeNext(after ?? next));
      router.refresh();
    } catch (err) {
      const { fields: f, form: message } = errors.fromApi(err);
      setFields(f);
      setFormError(message);
      setLoading(false);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}
      <Field label={t('fullName')} htmlFor="fullName" error={fields.fullName}>
        <Input id="fullName" name="fullName" autoComplete="name" invalid={Boolean(fields.fullName)} autoFocus />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('username')} htmlFor="username" error={fields.username} hint={t('usernameHint')}>
          <Input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" invalid={Boolean(fields.username)} />
        </Field>
        <Field label={t('dateOfBirth')} htmlFor="dateOfBirth" error={fields.dateOfBirth}>
          <Input id="dateOfBirth" name="dateOfBirth" type="date" max={today} min="1900-01-01" autoComplete="bday" invalid={Boolean(fields.dateOfBirth)} />
        </Field>
      </div>
      <Field label={t('email')} htmlFor="email" error={fields.email}>
        <Input id="email" name="email" type="email" autoComplete="email" dir="ltr" invalid={Boolean(fields.email)} />
      </Field>
      <Field label={t('phone')} htmlFor="phone" error={fields.phone} hint={t('phoneHint')}>
        <Input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" dir="ltr" placeholder="+964" invalid={Boolean(fields.phone)} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('country')} htmlFor="countryId" error={fields.countryId}>
          <Select id="countryId" name="countryId" value={countryId} onChange={(e) => setCountryId(e.target.value)} invalid={Boolean(fields.countryId)}>
            <option value="">{t('chooseCountry')}</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('city')} htmlFor="cityId" error={fields.cityId}>
          <Select id="cityId" name="cityId" defaultValue="" disabled={!countryId} invalid={Boolean(fields.cityId)} key={countryId}>
            <option value="">{t('chooseCity')}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('password')} htmlFor="password" error={fields.password} hint={t('passwordHint')}>
          <PasswordInput id="password" name="password" autoComplete="new-password" invalid={Boolean(fields.password)} showLabel={t('showPassword')} hideLabel={t('hidePassword')} />
        </Field>
        <Field label={t('confirmPassword')} htmlFor="confirmPassword" error={fields.confirmPassword}>
          <PasswordInput
            id="confirmPassword"
            name="confirmPassword"
            autoComplete="new-password"
            invalid={Boolean(fields.confirmPassword)}
            showLabel={t('showPassword')}
            hideLabel={t('hidePassword')}
          />
        </Field>
      </div>
      <div>
        <label className="flex items-start gap-3 text-sm text-fg">
          <input type="checkbox" name="terms" className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" aria-invalid={Boolean(fields.terms) || undefined} />
          <span>{t('acceptTerms')}</span>
        </label>
        {fields.terms ? (
          <p className="mt-1.5 text-xs text-danger" role="alert">
            {fields.terms}
          </p>
        ) : null}
      </div>
      <Button type="submit" size="lg" className="w-full" loading={loading}>
        {loading ? t('registering') : t('register')}
      </Button>
      <p className="text-center text-sm text-muted">
        {t('haveAccount')}{' '}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="font-semibold text-fg hover:underline">
          {t('signIn')}
        </Link>
      </p>
    </form>
  );
}
