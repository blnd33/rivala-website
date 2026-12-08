import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'inverse' | 'on-photo';
type Size = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold tracking-wide transition-[background-color,color,border-color,transform,box-shadow] duration-150 ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-50 select-none';

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)]',
  secondary: 'bg-surface-raised text-fg hover:bg-line-strong',
  outline: 'border border-line-strong text-fg hover:border-fg/60 hover:bg-fg/5',
  ghost: 'text-muted hover:text-fg hover:bg-fg/5',
  danger: 'bg-danger text-white hover:bg-danger/85',
  inverse: 'bg-cream text-ink-950 hover:bg-white',
  /** Outline for use on photographs, which stay dark in both themes. */
  'on-photo': 'border border-cream/35 text-cream hover:border-cream hover:bg-cream/10',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-sm rounded-sm',
  md: 'h-10 px-4 text-sm rounded-md',
  lg: 'h-12 px-6 text-base rounded-md',
};

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type ButtonProps = ComponentProps<'button'> & { variant?: Variant; size?: Size; loading?: boolean };

export function Button({ variant, size, loading, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

type LinkProps = ComponentProps<typeof Link> & { variant?: Variant; size?: Size; children: ReactNode };

export function ButtonLink({ variant, size, className, ...rest }: LinkProps) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}

export function IconButton({ className, label, ...rest }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-10 items-center justify-center rounded-md text-muted transition-colors hover:bg-fg/5 hover:text-fg',
        className,
      )}
      {...rest}
    />
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cn('size-4 animate-spin rounded-full border-2 border-current border-t-transparent', className)} />;
}
