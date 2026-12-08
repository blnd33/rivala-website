import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Link-based pagination: keeps every other query parameter and works without JavaScript. */
export function Pagination({
  page,
  pageSize,
  total,
  href,
  labels,
}: {
  page: number;
  pageSize: number;
  total: number;
  href: (page: number) => string;
  labels: { previous: string; next: string; page: string };
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const item = 'inline-flex h-9 items-center gap-1 rounded-md border border-line px-3 text-sm transition-colors hover:border-line-strong';
  const disabled = 'pointer-events-none opacity-40';
  return (
    <nav className="flex items-center justify-between gap-3 pt-4" aria-label="Pagination">
      <Link href={href(page - 1)} className={cn(item, page <= 1 && disabled)} aria-disabled={page <= 1}>
        <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
        {labels.previous}
      </Link>
      <span className="text-sm text-muted tabular">{labels.page}</span>
      <Link href={href(page + 1)} className={cn(item, page >= pages && disabled)} aria-disabled={page >= pages}>
        {labels.next}
        <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />
      </Link>
    </nav>
  );
}
