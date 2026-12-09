import type { Prisma } from '../../generated/prisma/client';
import { prisma, type Tx } from '../../db';
import { notFound } from '../../lib/errors';
import { hub } from '../realtime/hub';

/**
 * Every notification has a type the website translates (`notifications.types.<type>` in its
 * message files, filled from `data`). `title` and `body` are stored in English as the fallback
 * for clients without a translation, such as emails or older app versions.
 */
export const NOTIFICATION_TYPES = [
  'account.welcome',
  'account.password_changed',
  'account.roles_changed',
  'account.restored',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NewNotification {
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  data?: Record<string, string | number>;
}

/** Arguments for `notification.create`, for callers that batch writes in an array transaction. */
export function notificationCreate(userId: string, n: NewNotification) {
  return {
    data: { userId, type: n.type, title: n.title, body: n.body, link: n.link ?? null, data: (n.data ?? {}) as Prisma.InputJsonValue },
  };
}

/** Stores a notification. Call `announce` once the surrounding transaction has committed. */
export async function notify(db: Tx, userId: string, n: NewNotification) {
  await db.notification.create(notificationCreate(userId, n));
}

/** Tells the user's open pages, over live updates, that their unread count changed. */
export async function announce(userId: string) {
  hub.publish(`user:${userId}`, { kind: 'notifications', unread: await unreadCount(userId) });
}

export function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

export async function listNotifications(userId: string, page: { page: number; pageSize: number }) {
  const where = { userId };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page.page - 1) * page.pageSize,
      take: page.pageSize,
    }),
    prisma.notification.count({ where }),
    unreadCount(userId),
  ]);
  return {
    items: items.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      data: n.data,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    })),
    total,
    unread,
  };
}

export async function markRead(userId: string, id: string) {
  const { count } = await prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  if (count === 0 && !(await prisma.notification.count({ where: { id, userId } }))) throw notFound('Notification');
  await announce(userId);
  return { unread: await unreadCount(userId) };
}

export async function markAllRead(userId: string) {
  await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  await announce(userId);
  return { unread: 0 };
}
