import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ToastProvider } from '@/components/ui/toast';
import en from '../messages/en.json';
import ar from '../messages/ar.json';
import ckb from '../messages/ckb.json';

const MESSAGES = { en, ar, ckb } as const;

/** Renders a client component the way the app does: with messages and the toast host. */
export function renderWithIntl(ui: ReactNode, locale: keyof typeof MESSAGES = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="Asia/Baghdad">
      <ToastProvider>{ui}</ToastProvider>
    </NextIntlClientProvider>,
  );
}

/** A JSON envelope response like the API's. */
export function apiResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(status < 400 ? { data } : { error: data }), { status, headers: { 'content-type': 'application/json' } });
}
