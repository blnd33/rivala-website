'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { loginSchema } from '@rivala/shared';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { FormAlert } from './form-alert';
import { safeNext, useAuthErrors, type FieldErrors } from './form-errors';
import { PasswordInput } from './password-input';

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations('auth');
  const router = useRouter();
  const errors = useAuthErrors({ password: 'validation.passwordRequired' });
  const [fields, setFields] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const parsed = loginSchema.safeParse(data);
    setFormError(null);
    if (!parsed.success) {
      setFields(errors.fromIssues(parsed.error.issues));
      return;
    }
    setFields({});
    setLoading(true);
    try {
      await apiSend('POST', '/auth/login', parsed.data);
      router.push(safeNext(next));
      router.refresh();
    } catch (err) {
      const { fields: f, form } = errors.fromApi(err);
      setFields(f);
      setFormError(form);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}
      <Field label={t('identifier')} htmlFor="identifier" error={fields.identifier}>
        <Input id="identifier" name="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false} invalid={Boolean(fields.identifier)} autoFocus />
      </Field>
      <div>
        <Field label={t('password')} htmlFor="password" error={fields.password}>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            invalid={Boolean(fields.password)}
            showLabel={t('showPassword')}
            hideLabel={t('hidePassword')}
          />
        </Field>
        <div className="mt-2 text-end">
          <Link href="/forgot-password" className="text-sm font-medium text-accent-text hover:underline">
            {t('forgot')}
          </Link>
        </div>
      </div>
      <Button type="submit" size="lg" className="w-full" loading={loading}>
        {loading ? t('signingIn') : t('signIn')}
      </Button>
      <p className="text-center text-sm text-muted">
        {t('noAccount')}{' '}
        <Link href={next ? `/register?next=${encodeURIComponent(next)}` : '/register'} className="font-semibold text-fg hover:underline">
          {t('createAccount')}
        </Link>
      </p>
    </form>
  );
}
