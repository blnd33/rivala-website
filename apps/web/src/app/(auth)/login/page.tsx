import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { safeNext } from '@/lib/safe-next';
import { LoginForm } from '@/components/auth/login-form';
import { getMe } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth');
  return { title: t('signIn'), robots: { index: false } };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getMe()) redirect(safeNext(next));
  const t = await getTranslations('auth');
  return (
    <>
      <AuthHeading title={t('loginTitle')} subtitle={t('loginSubtitle')} />
      <LoginForm next={next} />
    </>
  );
}
