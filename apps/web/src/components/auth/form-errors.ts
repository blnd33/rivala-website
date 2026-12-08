'use client';
import { useTranslations } from 'next-intl';
import type { z } from 'zod';
import { ApiError } from '@/lib/api-error';

/** Localised message for each field, used for both client-side and API validation failures. */
const FIELD_KEYS: Record<string, string> = {
  identifier: 'validation.identifier',
  fullName: 'validation.fullName',
  username: 'usernameHint',
  email: 'validation.email',
  phone: 'phoneHint',
  password: 'passwordHint',
  dateOfBirth: 'validation.dateOfBirth',
  countryId: 'chooseCountry',
  cityId: 'chooseCity',
};

/** API conflicts that belong to a specific field rather than the whole form. */
const CODE_FIELDS: Record<string, string> = { EMAIL_TAKEN: 'email', USERNAME_TAKEN: 'username', PHONE_TAKEN: 'phone', TOO_YOUNG: 'dateOfBirth' };

export type FieldErrors = Record<string, string>;

export function useAuthErrors(overrides: Record<string, string> = {}) {
  const t = useTranslations('auth');

  function fieldMessage(field: string) {
    const key = overrides[field] ?? FIELD_KEYS[field];
    return key ? t(key) : t('errors.VALIDATION_ERROR');
  }

  function fromIssues(issues: z.core.$ZodIssue[]): FieldErrors {
    const out: FieldErrors = {};
    for (const issue of issues) {
      const field = String(issue.path[0] ?? 'form');
      out[field] ??= fieldMessage(field);
    }
    return out;
  }

  /** Splits an API failure into per-field messages and one form-level message. */
  function fromApi(err: unknown): { fields: FieldErrors; form: string | null } {
    if (!(err instanceof ApiError)) return { fields: {}, form: t('errors.generic') };
    const field = CODE_FIELDS[err.code];
    if (field) return { fields: { [field]: t(`errors.${err.code}`) }, form: null };
    if (err.code === 'VALIDATION_ERROR') {
      const fields: FieldErrors = {};
      for (const key of Object.keys(err.fieldErrors())) {
        const name = key.split('.')[0] ?? key;
        fields[name] = fieldMessage(name);
      }
      return { fields, form: Object.keys(fields).length ? null : t('errors.VALIDATION_ERROR') };
    }
    return { fields: {}, form: t.has(`errors.${err.code}`) ? t(`errors.${err.code}`) : err.message || t('errors.generic') };
  }

  return { fromIssues, fromApi, fieldMessage };
}

export { safeNext } from '@/lib/safe-next';
