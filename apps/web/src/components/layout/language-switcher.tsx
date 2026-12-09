'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Languages } from 'lucide-react';
import { LOCALES, LOCALE_LABELS, LOCALE_SHORT_LABELS, type Locale } from '@rivala/shared';
import { setLocaleAction } from '@/app/actions';
import { apiSend } from '@/lib/api.client';
import { cn } from '@/lib/cn';

export function LanguageSwitcher({ signedIn, variant = 'compact' }: { signedIn: boolean; variant?: 'compact' | 'list' }) {
  const t = useTranslations('prefs');
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();

  function choose(next: Locale) {
    if (next === locale) return;
    start(async () => {
      await setLocaleAction(next);
      if (signedIn) await apiSend('PATCH', '/auth/me', { locale: next }).catch(() => undefined);
      router.refresh();
    });
  }

  if (variant === 'list') {
    return (
      <div role="radiogroup" aria-label={t('language')} className="grid grid-cols-2 gap-2">
        {LOCALES.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={l === locale}
            lang={l}
            onClick={() => choose(l)}
            disabled={pending}
            className={cn(
              'rounded-md border px-3 py-2.5 text-start text-sm font-medium transition-colors',
              l === locale ? 'border-accent bg-accent/10 text-fg' : 'border-line text-muted hover:text-fg',
            )}
          >
            {LOCALE_LABELS[l]}
          </button>
        ))}
      </div>
    );
  }

  return (
    <label className="relative inline-flex h-10 items-center gap-1.5 rounded-md px-2 text-muted transition-colors focus-within:text-fg hover:bg-fg/5 hover:text-fg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
      <Languages className="size-4.5" aria-hidden />
      <span className="sr-only">{t('language')}</span>
      {/* The native select sits invisibly on top, so the control is as wide as the current language, not the longest one. */}
      <span aria-hidden className="whitespace-nowrap text-sm font-semibold">
        {LOCALE_SHORT_LABELS[locale as Locale]}
      </span>
      <select
        value={locale}
        onChange={(e) => choose(e.target.value as Locale)}
        disabled={pending}
        className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0 outline-none"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l} className="bg-surface text-fg">
            {LOCALE_LABELS[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
