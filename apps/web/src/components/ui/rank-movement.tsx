import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Green up / red down / grey flat, with an accessible label so colour is never the only cue. */
export function RankMovement({
  position,
  previous,
  newLabel = 'New',
  className,
}: {
  position: number;
  previous: number | null;
  newLabel?: string;
  className?: string;
}) {
  if (previous === null) {
    return <span className={cn('text-[10px] font-bold uppercase tracking-wider text-gold', className)}>{newLabel}</span>;
  }
  const delta = previous - position;
  if (delta === 0) {
    return (
      <span className={cn('inline-flex items-center text-muted', className)} aria-label="No change" role="img">
        <Minus className="size-3.5" aria-hidden />
      </span>
    );
  }
  const up = delta > 0;
  return (
    <span
      className={cn('inline-flex items-center gap-0.5 text-xs font-bold tabular', up ? 'text-success' : 'text-danger', className)}
      aria-label={up ? `Up ${delta}` : `Down ${-delta}`}
      role="img"
    >
      {up ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />}
      {Math.abs(delta)}
    </span>
  );
}
