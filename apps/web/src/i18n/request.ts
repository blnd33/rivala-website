import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@rivala/shared';

export const LOCALE_COOKIE = 'rivala_locale';

type Messages = { [key: string]: string | Messages };

/** Missing keys in a translation fall back to English rather than showing raw keys. */
function mergeMessages(base: Messages, override: Messages): Messages {
  const out: Messages = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const current = out[key];
    out[key] =
      typeof value === 'object' && typeof current === 'object' ? mergeMessages(current, value) : value;
  }
  return out;
}

async function pickLocale(): Promise<Locale> {
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;
  // First visit: honour the browser's language when we support it.
  const accepted = (await headers()).get('accept-language') ?? '';
  for (const part of accepted.split(',')) {
    const tag = part.split(';')[0]?.trim().toLowerCase() ?? '';
    const base = tag.split('-')[0];
    if (isLocale(tag)) return tag;
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}

export default getRequestConfig(async ({ locale: requested }) => {
  // An explicit locale (e.g. a share image rendered for ?locale=ckb) wins over cookie and browser.
  const locale = isLocale(requested) ? requested : await pickLocale();
  const english = (await import('../../messages/en.json')).default as Messages;
  const messages =
    locale === 'en' ? english : mergeMessages(english, (await import(`../../messages/${locale}.json`)).default as Messages);
  return { locale, messages, timeZone: 'Asia/Baghdad' };
});
