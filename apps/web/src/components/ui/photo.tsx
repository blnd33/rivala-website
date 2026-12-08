import { cn } from '@/lib/cn';
import { sizedImage } from '@/lib/format';

const WIDTHS = [480, 768, 1080, 1440, 2000];

/**
 * Responsive photograph for stored Unsplash URLs (resized by the CDN through its `w`
 * parameter). Other hosts render as a plain lazy image.
 */
export function Photo({
  src,
  alt,
  sizes = '100vw',
  priority,
  className,
}: {
  src: string;
  alt: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  const unsplash = src.includes('images.unsplash.com');
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={unsplash ? sizedImage(src, 1080) : src}
      srcSet={unsplash ? WIDTHS.map((w) => `${sizedImage(src, w)} ${w}w`).join(', ') : undefined}
      sizes={unsplash ? sizes : undefined}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      className={cn('h-full w-full object-cover', className)}
    />
  );
}
