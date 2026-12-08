import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Tone = 'neutral' | 'accent' | 'away' | 'success' | 'danger' | 'gold' | 'live';

const tones: Record<Tone, string> = {
  neutral: 'bg-fg/8 text-muted',
  accent: 'bg-accent/15 text-accent-text',
  away: 'bg-away/25 text-fg',
  success: 'bg-success/15 text-success',
  danger: 'bg-danger/15 text-danger',
  gold: 'bg-gold/15 text-gold',
  live: 'bg-accent text-white',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xs px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider',
        tones[tone],
        className,
      )}
    >
      {tone === 'live' ? <span aria-hidden className="live-dot size-1.5 rounded-full bg-white" /> : null}
      {children}
    </span>
  );
}
