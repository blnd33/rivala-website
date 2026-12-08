'use server';
import { cookies } from 'next/headers';
import { isLocale } from '@rivala/shared';
import { LOCALE_COOKIE } from '@/i18n/request';

/** Stores the chosen language for a year. Signed-in users also get it saved on their account by the client. */
export async function setLocaleAction(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}
