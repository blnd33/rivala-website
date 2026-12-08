import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AuthHeading } from '@/components/auth/auth-heading';
import { safeNext } from '@/lib/safe-next';
import { RegisterForm } from '@/components/auth/register-form';
import { apiTry } from '@/lib/api.server';
import { getMe } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth');
  return { title: t('register'), robots: { index: false } };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getMe()) redirect(safeNext(next));
  const [t, countries] = await Promise.all([
    getTranslations('auth'),
    apiTry<{ id: string; name: string; code: string }[]>('/countries'),
  ]);
  return (
    <>
      <AuthHeading title={t('registerTitle')} subtitle={t('registerSubtitle')} />
      <RegisterForm countries={countries ?? []} next={next} />
    </>
  );
}
