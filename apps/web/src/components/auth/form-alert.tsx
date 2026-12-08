import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/cn';

export function FormAlert({ tone = 'error', children }: { tone?: 'error' | 'success'; children: React.ReactNode }) {
  const Icon = tone === 'error' ? AlertCircle : CheckCircle2;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-md border px-3.5 py-3 text-sm',
        tone === 'error' ? 'border-danger/40 bg-danger/8 text-fg' : 'border-success/40 bg-success/8 text-fg',
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', tone === 'error' ? 'text-danger' : 'text-success')} aria-hidden />
      <div>{children}</div>
    </div>
  );
}
