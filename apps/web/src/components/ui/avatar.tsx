import { cn } from '@/lib/cn';
import { initials, sizedImage } from '@/lib/format';

const sizes = {
  xs: 'size-7 text-[10px]',
  sm: 'size-9 text-xs',
  md: 'size-12 text-sm',
  lg: 'size-20 text-xl',
  xl: 'size-28 text-3xl',
} as const;
const px = { xs: 28, sm: 36, md: 48, lg: 80, xl: 112 } as const;

export function Avatar({
  name,
  src,
  size = 'sm',
  side,
  className,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof sizes;
  side?: 'home' | 'away';
  className?: string;
}) {
  const ring = side === 'home' ? 'ring-2 ring-accent' : side === 'away' ? 'ring-2 ring-away' : 'ring-1 ring-line';
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={sizedImage(src, px[size] * 2)}
        alt=""
        width={px[size]}
        height={px[size]}
        loading="lazy"
        decoding="async"
        className={cn('shrink-0 rounded-full object-cover', sizes[size], ring, className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-surface-raised font-display font-bold text-fg',
        sizes[size],
        ring,
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
