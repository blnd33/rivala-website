export const LOCALES = ['en', 'ar', 'ckb', 'kmr'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const RTL_LOCALES: readonly Locale[] = ['ar', 'ckb', 'kmr'];

export const LOCALE_LABELS: Record<Locale, string> = {
  en: 'English',
  ar: 'العربية',
  ckb: 'کوردی (سۆرانی)',
  kmr: 'کوردی (بادینی)',
};

/** For tight spots such as the header, where the dialect name alone is clear. */
export const LOCALE_SHORT_LABELS: Record<Locale, string> = {
  en: 'English',
  ar: 'العربية',
  ckb: 'سۆرانی',
  kmr: 'بادینی',
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

export function localeDir(locale: Locale): 'rtl' | 'ltr' {
  return RTL_LOCALES.includes(locale) ? 'rtl' : 'ltr';
}

/** Feature flags that gate whole modules. Unbuilt modules ship disabled. */
export const MODULE_FLAGS = [
  'module.rankings',
  'module.tournaments',
  'module.matches',
  'module.players',
  'module.teams',
  'module.venues',
  'module.news',
  'module.store',
] as const;
export type ModuleFlag = (typeof MODULE_FLAGS)[number];
