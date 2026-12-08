'use client';
import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { useTranslations } from 'next-intl';
import { Moon, Sun } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import { apiSend } from '@/lib/api.client';

export function ThemeToggle({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations('prefs');
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isLight = mounted && resolvedTheme === 'light';
  return (
    <IconButton
      label={t('toggleTheme')}
      onClick={() => {
        const next = isLight ? 'dark' : 'light';
        setTheme(next);
        if (signedIn) void apiSend('PATCH', '/auth/me', { theme: next }).catch(() => undefined);
      }}
    >
      {isLight ? <Moon className="size-4.5" aria-hidden /> : <Sun className="size-4.5" aria-hidden />}
    </IconButton>
  );
}
