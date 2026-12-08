'use client';
import type { ReactNode } from 'react';
import { ThemeProvider } from 'next-themes';
import { MotionConfig } from 'motion/react';
import { ToastProvider } from '@/components/ui/toast';

/** Dark is the brand default; a signed-in user's saved theme wins on a fresh device. */
export function Providers({ children, theme = 'dark' }: { children: ReactNode; theme?: string }) {
  return (
    <ThemeProvider
      attribute="data-theme"
      defaultTheme={theme}
      enableSystem={false}
      themes={['dark', 'light']}
      storageKey="rivala-theme"
      disableTransitionOnChange
    >
      <MotionConfig reducedMotion="user">
        <ToastProvider>{children}</ToastProvider>
      </MotionConfig>
    </ThemeProvider>
  );
}
