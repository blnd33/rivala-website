'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { forgotPasswordSchema, resetPasswordSchema } from '@rivala/shared';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { FormAlert } from './form-alert';
import { useAuthErrors, type FieldErrors } from './form-errors';
import { PasswordInput } from './password-input';

export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const errors = useAuthErrors();
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    setFormError(null);
    if (!parsed.success) {
      setFields(errors.fromIssues(parsed.error.issues));
      return;
    }
    setFields({});
    setLoading(true);
    try {
      await apiSend('POST', '/auth/password/forgot', parsed.data);
      setSent(true);
    } catch (err) {
      const { fields: f, form } = errors.fromApi(err);
      setFields(f);
      setFormError(form);
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-5">
        <FormAlert tone="success">{t('forgotSent')}</FormAlert>
        <ButtonLink href="/login" variant="outline" size="lg" className="w-full">
          {t('backToLogin')}
        </ButtonLink>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}
      <Field label={t('email')} htmlFor="email" error={fields.email}>
        <Input id="email" name="email" type="email" autoComplete="email" dir="ltr" invalid={Boolean(fields.email)} autoFocus />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={loading}>
        {loading ? t('sending') : t('sendLink')}
      </Button>
      <p className="text-center text-sm">
        <Link href="/login" className="font-semibold text-muted hover:text-fg">
          {t('backToLogin')}
        </Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string | null }) {
  const t = useTranslations('auth');
  const errors = useAuthErrors();
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!token) {
    return (
      <div className="space-y-5">
        <FormAlert>{t('resetMissing')}</FormAlert>
        <ButtonLink href="/forgot-password" variant="outline" size="lg" className="w-full">
          {t('sendLink')}
        </ButtonLink>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-5">
        <FormAlert tone="success">{t('resetDone')}</FormAlert>
        <ButtonLink href="/login" size="lg" className="w-full">
          {t('signIn')}
        </ButtonLink>
      </div>
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = resetPasswordSchema.safeParse({ token, password: form.get('password') });
    const found: FieldErrors = parsed.success ? {} : errors.fromIssues(parsed.error.issues);
    if (form.get('password') !== form.get('confirmPassword')) found.confirmPassword = t('passwordsDiffer');
    setFormError(null);
    setFields(found);
    if (!parsed.success || Object.keys(found).length) {
      if (found.token) setFormError(t('resetMissing'));
      return;
    }
    setLoading(true);
    try {
      await apiSend('POST', '/auth/password/reset', parsed.data);
      setDone(true);
    } catch (err) {
      const { fields: f, form: message } = errors.fromApi(err);
      setFields(f);
      setFormError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}
      <Field label={t('newPassword')} htmlFor="password" error={fields.password} hint={t('passwordHint')}>
        <PasswordInput id="password" name="password" autoComplete="new-password" invalid={Boolean(fields.password)} showLabel={t('showPassword')} hideLabel={t('hidePassword')} autoFocus />
      </Field>
      <Field label={t('confirmPassword')} htmlFor="confirmPassword" error={fields.confirmPassword}>
        <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" invalid={Boolean(fields.confirmPassword)} showLabel={t('showPassword')} hideLabel={t('hidePassword')} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={loading}>
        {t('resetButton')}
      </Button>
    </form>
  );
}
