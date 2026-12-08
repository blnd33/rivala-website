import { Skeleton } from '@/components/ui/states';

/** Homepage skeleton: the hero block, a sports grid and a ranking board in their final shapes. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="-mt-16 flex min-h-[100svh] items-end bg-ink-950 pt-16">
        <div className="wrap w-full space-y-5 pb-20">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-[clamp(9rem,26vw,20rem)] w-full max-w-4xl" />
          <Skeleton className="h-5 w-full max-w-xl" />
          <div className="flex gap-3">
            <Skeleton className="h-12 w-40" />
            <Skeleton className="h-12 w-48" />
          </div>
        </div>
      </div>
      <div className="wrap py-16">
        <Skeleton className="mb-8 h-10 w-64" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/3]" />
          ))}
        </div>
      </div>
      <div className="wrap pb-16">
        <Skeleton className="mb-8 h-10 w-56" />
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      </div>
    </div>
  );
}
