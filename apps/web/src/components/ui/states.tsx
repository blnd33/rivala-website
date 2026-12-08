import type { ReactNode } from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import { cn } from '@/lib/cn';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('skeleton rounded-md', className)} />;
}

export function EmptyState({ message, icon, action, className }: { message: string; icon?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line px-6 py-12 text-center', className)}>
      <span className="text-muted">{icon ?? <Inbox className="size-6" aria-hidden />}</span>
      <p className="max-w-sm text-sm text-muted">{message}</p>
      {action}
    </div>
  );
}

export function ErrorState({ title, message, action, className }: { title?: string; message: string; action?: ReactNode; className?: string }) {
  return (
    <div
      role="alert"
      className={cn('flex flex-col items-center justify-center gap-3 rounded-lg border border-danger/30 bg-danger/5 px-6 py-10 text-center', className)}
    >
      <AlertTriangle className="size-6 text-danger" aria-hidden />
      {title ? <p className="font-semibold text-fg">{title}</p> : null}
      <p className="max-w-sm text-sm text-muted">{message}</p>
      {action}
    </div>
  );
}
