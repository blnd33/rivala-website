import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '../messages/en.json';
import ar from '../messages/ar.json';
import { NotificationBell, type NotificationItem } from '@/components/layout/notification-bell';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

/** A WebSocket stand-in the tests can drive. */
class FakeSocket {
  static last: FakeSocket | null = null;
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  emit(msg: object) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

const USER = '7d0f1f43-0b5c-4f87-9a1e-1d6a0c2b7e11';
let unread = 0;
let items: NotificationItem[] = [];
let calls: { method: string; url: string }[] = [];

function respond(data: unknown, meta?: object) {
  return new Response(JSON.stringify({ data, ...(meta ? { meta } : {}) }), { status: 200, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
  unread = 0;
  items = [];
  calls = [];
  push.mockReset();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, url });
      if (url.endsWith('/notifications/unread-count')) return respond({ unread });
      if (url.includes('/notifications?')) return respond(items, { page: 1, pageSize: 20, total: items.length, unread });
      if (url.endsWith('/notifications/read-all')) {
        unread = 0;
        return respond({ unread: 0 });
      }
      if (url.match(/\/notifications\/[^/]+\/read$/)) {
        unread = Math.max(0, unread - 1);
        return respond({ unread });
      }
      throw new Error(`unexpected ${method} ${url}`);
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function renderBell(locale: 'en' | 'ar' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : ar} timeZone="Asia/Baghdad">
      <NotificationBell userId={USER} />
    </NextIntlClientProvider>,
  );
}

const welcome: NotificationItem = {
  id: 'n1',
  type: 'account.welcome',
  title: 'Welcome to RIVALA',
  body: 'stored English body',
  link: '/account',
  data: { rivalaId: 'RVL-000042' },
  readAt: null,
  createdAt: new Date(Date.now() - 60_000).toISOString(),
};

describe('NotificationBell', () => {
  it('shows the unread count in its label and badge', async () => {
    unread = 3;
    renderBell();
    expect(await screen.findByRole('button', { name: 'Notifications (3 unread)' })).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('opens on an empty state when there is nothing new', async () => {
    renderBell();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText("You're all caught up.")).toBeTruthy();
  });

  it('renders notifications from their type in the reader’s language, with stored text as fallback', async () => {
    unread = 2;
    items = [welcome, { ...welcome, id: 'n2', type: 'something.unknown', title: 'Stored title', body: 'Stored body' }];
    renderBell('ar');
    fireEvent.click(await screen.findByRole('button', { name: /الإشعارات/ }));
    expect(await screen.findByText('أهلاً بك في RIVALA')).toBeTruthy();
    expect(screen.getByText(/RVL-000042/)).toBeTruthy();
    expect(screen.getByText('Stored title')).toBeTruthy();
  });

  it('marks a notification read and follows its link', async () => {
    unread = 1;
    items = [welcome];
    renderBell();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications (1 unread)' }));
    fireEvent.click(await screen.findByText('Welcome to RIVALA'));
    expect(push).toHaveBeenCalledWith('/account');
    await waitFor(() => expect(calls).toContainEqual({ method: 'POST', url: '/api/v1/notifications/n1/read' }));
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  });

  it('marks everything read', async () => {
    unread = 2;
    items = [welcome, { ...welcome, id: 'n2' }];
    renderBell();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications (2 unread)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'POST', url: '/api/v1/notifications/read-all' }));
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  });

  it('follows the user’s live channel and updates the count as events arrive', async () => {
    renderBell();
    const socket = FakeSocket.last!;
    expect(socket.url).toBe(`ws://${window.location.host}/api/v1/ws`);
    act(() => socket.open());
    expect(socket.sent).toEqual([{ type: 'subscribe', channel: `user:${USER}` }]);
    act(() => socket.emit({ type: 'event', channel: `user:${USER}`, payload: { kind: 'notifications', unread: 5 } }));
    expect(screen.getByRole('button', { name: 'Notifications (5 unread)' })).toBeTruthy();
    // Events for other channels are ignored.
    act(() => socket.emit({ type: 'event', channel: 'user:someone-else', payload: { kind: 'notifications', unread: 9 } }));
    expect(screen.getByRole('button', { name: 'Notifications (5 unread)' })).toBeTruthy();
  });
});
