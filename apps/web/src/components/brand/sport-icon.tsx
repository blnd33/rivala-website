import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Line icons for each sport, drawn on a 24px grid with a 1.75 stroke to sit beside Lucide icons. */
const PATHS: Record<string, ReactNode> = {
  football: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5l3.6 2.6-1.4 4.2H9.8l-1.4-4.2z" />
      <path d="M12 3v4.5M15.6 10.1l4.9-1.6M14.2 14.3l3 4.1M9.8 14.3l-3 4.1M8.4 10.1l-4.9-1.6" />
    </>
  ),
  padel: (
    <>
      <path d="M14.5 3.5a6 6 0 0 1 0 8.5l-2.8 2.8a2 2 0 0 1-2.8 0l-.7-.7a2 2 0 0 1 0-2.8L11 8.5a6 6 0 0 1 3.5-5z" />
      <path d="M8.2 14.1l-4.7 4.7a1.4 1.4 0 0 0 2 2l4.7-4.7" />
      <circle cx="13" cy="7" r=".6" fill="currentColor" />
      <circle cx="15.5" cy="9" r=".6" fill="currentColor" />
      <circle cx="19" cy="18" r="2" />
    </>
  ),
  volleyball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3c-1.5 3.5-1.2 7 1 9.5" />
      <path d="M20.6 14.5c-3.7-.4-6.8-.1-7.6-2" />
      <path d="M5 17.8c2.2-3 4.8-5 8-5.3" />
      <path d="M12 3c3.5 1.2 6.7 4.6 8.6 11.5M5 17.8C4 13 6 8 12 3" />
    </>
  ),
  'table-tennis': (
    <>
      <circle cx="9.5" cy="9.5" r="6" />
      <path d="M13.7 13.7l5.8 5.8a1.5 1.5 0 0 1-2.1 2.1l-5.8-5.8" />
      <circle cx="19" cy="5" r="2" />
    </>
  ),
  snooker: (
    <>
      <circle cx="8" cy="15" r="3" />
      <circle cx="14" cy="15" r="3" />
      <circle cx="11" cy="9.8" r="3" />
      <path d="M21 3l-6.5 6.5" />
    </>
  ),
  pool: (
    <>
      <circle cx="11" cy="13" r="7" />
      <circle cx="11" cy="13" r="3" />
      <path d="M10 12.2l1-.8v3.4" />
      <path d="M21 3l-4.5 4.5" />
    </>
  ),
  esports: (
    <>
      <path d="M7 8h10a4 4 0 0 1 4 4v2.5a2.5 2.5 0 0 1-4.5 1.5L15 14H9l-1.5 2a2.5 2.5 0 0 1-4.5-1.5V12a4 4 0 0 1 4-4z" />
      <path d="M8 10.5v3M6.5 12h3" />
      <circle cx="15.5" cy="11" r=".7" fill="currentColor" />
      <circle cx="17" cy="12.8" r=".7" fill="currentColor" />
    </>
  ),
};

export function SportIcon({ icon, className, title }: { icon: string; className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('size-5 shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      {PATHS[icon] ?? <circle cx="12" cy="12" r="9" />}
    </svg>
  );
}

/** Icon keys the admin can pick for a sport. Unknown keys render a plain circle. */
export const SPORT_ICON_KEYS = Object.keys(PATHS);
