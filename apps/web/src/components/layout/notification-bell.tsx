'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { Bell, CheckCheck } from 'lucide-react';
import { apiFetch, apiSend } from '@/lib/api.client';
import { cn } from '@/lib/cn';
import { useLiveChannel } from '@/lib/live';

export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  data: Record<string, string | number>;
  readAt: string | null;
  createdAt: string;
};

const LIST_SIZE = 20;
/** Fallback refresh for when live updates are unavailable (e.g. a proxy without WebSockets). */
const POLL_MS = 120_000;

/** Translated title and body for a notification, falling back to the English text it was stored with. */
export function useNotificationText() {
  const t = useTranslations('notifications.types');
  return (n: Pick<NotificationItem, 'type' | 'title' | 'body' | 'data'>) => {
    const key = n.type.replace(/[^a-z_.]/gi, '');
    const has = (part: 'title' | 'body') => key.length > 0 && t.has(`${key}.${part}`);
    return {
      title: has('title') ? t(`${key}.title`, n.data) : n.title,
      body: has('body') ? t(`${key}.body`, n.data) : n.body,
    };
  };
}

export function NotificationBell({ userId }: { userId: string }) {
  const t = useTranslations('notifications');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const text = useNotificationText();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      const res = await apiFetch<{ unread: number }>('/notifications/unread-count');
      setUnread(res.data.unread);
    } catch {
      // Keep the last known count; the bell still opens and shows the error there.
    }
  }, []);

  const loadList = useCallback(async () => {
    setFailed(false);
    try {
      const res = await apiFetch<NotificationItem[]>(`/notifications?pageSize=${LIST_SIZE}`);
      setItems(res.data);
      const meta = res.meta as { unread?: number } | undefined;
      if (typeof meta?.unread === 'number') setUnread(meta.unread);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refreshCount();
    const timer = setInterval(refreshCount, POLL_MS);
    const onFocus = () => void refreshCount();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshCount]);

  useLiveChannel(
    `user:${userId}`,
    (payload) => {
      const p = payload as { kind?: string; unread?: number };
      if (p.kind !== 'notifications' || typeof p.unread !== 'number') return;
      setUnread(p.unread);
      if (open) void loadList();
      else setItems(null);
    },
    () => void refreshCount(),
  );

  useEffect(() => {
    if (!open) return;
    if (items === null) void loadList();
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, items, loadList]);

  async function openItem(n: NotificationItem) {
    if (!n.readAt) {
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) ?? null);
      setUnread((u) => Math.max(0, u - 1));
      void apiSend<{ unread: number }>('POST', `/notifications/${n.id}/read`).then((r) => setUnread(r.unread)).catch(() => undefined);
    }
    if (n.link?.startsWith('/')) {
      setOpen(false);
      router.push(n.link);
    }
  }

  async function markAll() {
    setItems((list) => list?.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })) ?? null);
    setUnread(0);
    await apiSend('POST', '/notifications/read-all').catch(() => void loadList());
  }

  const label = unread > 0 ? `${t('title')} (${t('unread', { count: unread })})` : t('title');
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        className="relative inline-flex size-10 items-center justify-center rounded-md text-muted transition-colors hover:bg-fg/5 hover:text-fg"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 ? (
          <span
            aria-hidden
            className="tabular absolute end-1 top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold leading-4 text-white"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label={t('title')}
          // Phones: pinned inside the screen edges whatever the reading direction. Larger screens: under the bell.
          className="fixed inset-x-3 top-16 z-50 rounded-lg border border-line bg-surface shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-12 sm:w-[22rem]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="font-display text-lg font-bold uppercase tracking-tight text-fg">{t('title')}</p>
            {unread > 0 ? (
              <button type="button" onClick={markAll} className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-text hover:underline">
                <CheckCheck className="size-3.5" aria-hidden />
                {t('markAllRead')}
              </button>
            ) : null}
          </div>
          <div className="max-h-[min(28rem,70vh)] overflow-y-auto p-1.5">
            {failed ? (
              <div role="alert" className="px-3 py-6 text-center text-sm text-muted">
                <p>{t('error')}</p>
                <button type="button" onClick={loadList} className="mt-2 font-semibold text-accent-text hover:underline">
                  {t('retry')}
                </button>
              </div>
            ) : items === null ? (
              <ul aria-busy="true" className="space-y-1.5 p-1.5">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="skeleton h-14 rounded-md" />
                ))}
              </ul>
            ) : items.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-muted">{t('empty')}</p>
            ) : (
              <ul>
                {items.map((n) => {
                  const { title, body } = text(n);
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => openItem(n)}
                        className={cn(
                          'flex w-full gap-3 rounded-md px-3 py-2.5 text-start transition-colors hover:bg-fg/5',
                          !n.readAt && 'bg-accent/5',
                        )}
                      >
                        <span
                          aria-hidden
                          className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-accent')}
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-fg">
                            {title}
                            {!n.readAt ? <span className="sr-only"> ({t('new')})</span> : null}
                          </span>
                          <span className="mt-0.5 block text-sm text-muted">{body}</span>
                          <time dateTime={n.createdAt} className="mt-1 block text-xs text-muted">
                            {/* A notification newer than the last clock tick reads as "now", never "in N seconds". */}
                            {format.relativeTime(new Date(n.createdAt), new Date(Math.max(now.getTime(), Date.parse(n.createdAt))))}
                          </time>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
