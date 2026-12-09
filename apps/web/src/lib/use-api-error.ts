'use client';
import { useTranslations } from 'next-intl';
import { ApiError } from './api-error';

/**
 * Turns an API failure into a message for the visitor: the translated text for its error code
 * when there is one, otherwise the API's own message.
 */
export function useApiError() {
  const t = useTranslations('errors');
  return (err: unknown) => {
    if (!(err instanceof ApiError)) return t('generic');
    if (t.has(err.code)) return t(err.code);
    return err.message || t('generic');
  };
}
