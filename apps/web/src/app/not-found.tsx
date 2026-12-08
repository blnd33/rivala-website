import { getTranslations } from 'next-intl/server';
import { Logo } from '@/components/brand/logo';
import { ButtonLink } from '@/components/ui/button';

export default async function NotFound() {
  const t = await getTranslations('common');
  return (
    <main className="wrap flex min-h-[100dvh] flex-col items-center justify-center gap-6 py-20 text-center">
      <Logo />
      <p className="font-display text-[clamp(6rem,20vw,12rem)] font-extrabold leading-none text-accent">404</p>
      <h1 className="font-display text-3xl font-bold uppercase tracking-tight">{t('notFoundTitle')}</h1>
      <p className="max-w-md text-muted">{t('notFoundBody')}</p>
      <ButtonLink href="/">{t('goHome')}</ButtonLink>
    </main>
  );
}
