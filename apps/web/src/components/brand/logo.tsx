import { cn } from '@/lib/cn';

/**
 * The RIVALA mark: two opposing blades — red for one rival, steel-teal for the other —
 * meeting in a single arena. The wordmark is set in the condensed display face.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8 shrink-0', className)} aria-hidden>
      <rect width="32" height="32" rx="6" fill="#0A151B" />
      <path d="M7 25L15.5 6h4.2L11.2 25z" fill="#EC2743" />
      <path d="M25 25h-4.2l-4.3-9.4 2.1-4.6z" fill="#3F7389" />
      <path d="M7 25h18" stroke="#F5F0EB" strokeOpacity=".22" strokeWidth="1.2" />
    </svg>
  );
}

export function Logo({ className, name = 'RIVALA' }: { className?: string; name?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)} dir="ltr">
      <LogoMark />
      <span className="font-[family-name:var(--font-barlow-condensed)] text-2xl font-extrabold uppercase leading-none tracking-[0.08em] text-fg">
        {name}
      </span>
    </span>
  );
}
