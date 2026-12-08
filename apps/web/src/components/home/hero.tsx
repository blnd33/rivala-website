'use client';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { HeroBannerDto, MatchCardDto } from '@rivala/shared';
import { SportIcon } from '@/components/brand/sport-icon';
import { ButtonLink } from '@/components/ui/button';
import { Photo } from '@/components/ui/photo';
import { Avatar } from '@/components/ui/avatar';

type Copy = {
  eyebrow: string;
  title: string;
  body: string;
  join: string;
  explore: string;
  liveNow: string | null;
  liveLabel: string;
};

const ease = [0.22, 1, 0.36, 1] as const;

export function Hero({ banners, featuredLive, copy }: { banners: HeroBannerDto[]; featuredLive: MatchCardDto | null; copy: Copy }) {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduced || banners.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % banners.length), 7000);
    return () => clearInterval(id);
  }, [banners.length, reduced]);

  // "YOUR GAME. YOUR RANK. YOUR LEGACY." → one line per sentence, the middle one in red.
  const lines = copy.title.split(/(?<=\.)\s+/).filter(Boolean);
  const banner = banners[index];

  return (
    <section aria-labelledby="hero-title" className="relative isolate -mt-16 flex min-h-[100svh] items-end overflow-hidden pt-16">
      <div className="absolute inset-0 -z-10 bg-ink-950">
        <AnimatePresence initial={false}>
          {banner ? (
            <motion.div
              key={banner.imageUrl}
              className="absolute inset-0"
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ opacity: { duration: 1.2 }, scale: { duration: 8, ease: 'linear' } }}
            >
              <Photo src={banner.imageUrl} alt={banner.alt} priority={index === 0} sizes="100vw" />
            </motion.div>
          ) : null}
        </AnimatePresence>
        {/* Legibility: a deep wash from the bottom and from the reading edge. */}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/70 to-ink-950/20" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-ink-950/85 via-ink-950/30 to-transparent rtl:bg-gradient-to-l" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-rival-500 via-rival-700 to-steel-500" />
      </div>

      <div className="wrap grid w-full gap-10 pb-16 pt-28 md:pb-20 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-8">
          <motion.p
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease }}
            className="mb-5 flex flex-wrap items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-cream/80"
          >
            <span className="h-px w-8 bg-rival-500" aria-hidden />
            {copy.eyebrow}
          </motion.p>
          <h1 id="hero-title" className="font-display text-[clamp(3rem,9vw,7.5rem)] font-extrabold uppercase leading-[0.88] tracking-tight text-cream">
            {lines.map((line, i) => (
              <motion.span
                key={line}
                className={i === 1 ? 'block text-rival-500' : 'block'}
                initial={reduced ? false : { opacity: 0, y: 28 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.08 + i * 0.1, ease }}
              >
                {line}
              </motion.span>
            ))}
          </h1>
          <motion.p
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.4, ease }}
            className="mt-6 max-w-xl text-lg leading-relaxed text-cream/85"
          >
            {copy.body}
          </motion.p>
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.5, ease }}
            className="mt-8 flex flex-wrap gap-3"
          >
            <ButtonLink href="/register" size="lg">
              {copy.join}
            </ButtonLink>
            <ButtonLink href="#rankings" size="lg" variant="on-photo">
              {copy.explore}
            </ButtonLink>
          </motion.div>
        </div>

        {featuredLive ? (
          <motion.a
            href="#live"
            initial={reduced ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.65, ease }}
            className="group block rounded-lg border border-cream/15 bg-ink-950/70 p-4 text-cream backdrop-blur-md transition-colors hover:border-cream/35 lg:col-span-4"
          >
            <div className="mb-3 flex items-center justify-between text-xs font-bold uppercase tracking-wider">
              <span className="inline-flex items-center gap-2">
                <span className="live-dot size-2 rounded-full bg-rival-500" aria-hidden />
                {copy.liveNow ?? copy.liveLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 text-cream/70">
                <SportIcon icon={featuredLive.sport.icon} className="size-4" />
                {featuredLive.sport.name}
              </span>
            </div>
            {[
              { side: featuredLive.home, bar: 'bg-rival-500' },
              { side: featuredLive.away, bar: 'bg-[#3F7389]' },
            ].map(({ side, bar }) => (
              <div key={side.name} className="relative flex items-center gap-3 py-1.5 ps-3.5">
                <span aria-hidden className={`absolute inset-y-1 start-0 w-1 rounded-full ${bar}`} />
                <Avatar name={side.name} src={side.imageUrl} size="xs" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{side.name}</span>
                <span className="font-display text-3xl font-bold leading-none tabular">{side.score ?? 0}</span>
              </div>
            ))}
            {featuredLive.detail ? (
              <p className="mt-2 text-xs font-semibold text-cream/60 tabular" dir="ltr">
                {featuredLive.detail}
              </p>
            ) : null}
          </motion.a>
        ) : null}
      </div>
    </section>
  );
}
