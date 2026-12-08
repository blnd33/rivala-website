'use client';
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/states';

export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('common');
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="wrap flex min-h-[60vh] items-center justify-center py-20">
      <ErrorState
        className="w-full max-w-lg"
        title={t('errorTitle')}
        message={t('errorBody')}
        action={
          <Button variant="outline" onClick={reset}>
            {t('retry')}
          </Button>
        }
      />
    </div>
  );
}
