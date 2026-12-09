import { SUPER_ADMIN_ROLE } from '@rivala/shared';
import { prisma, type Prisma, type Tx } from '../../db';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';
import { announce, notify } from '../notifications/service';
import { csvEscape, skipTake } from '../../lib/http';

interface Actor {
  id: string;
  ip?: string;
  roles: string[];
}

export interface UserListQuery {
  page: number;
  pageSize: number;
  q?: string;
  status?: 'ACTIVE' | 'SUSPENDED';
  role?: string;
}

function whereFor(query: Omit<UserListQuery, 'page' | 'pageSize'>): Prisma.UserWhereInput {
  const q = query.q?.trim();
  return {
    deletedAt: null,
    ...(query.status ? { status: query.status } : {}),
    ...(query.role ? { roles: { some: { role: { key: query.role } } } } : {}),
    ...(q
      ? {
          OR: [
            { username: { contains: q.toLowerCase() } },
            { email: { contains: q.toLowerCase() } },
            { phone: { contains: q } },
            { profile: { fullName: { contains: q, mode: 'insensitive' } } },
            { player: { rivalaId: { equals: q.toUpperCase() } } },
          ],
        }
      : {}),
  };
}

const listInclude = {
  profile: { include: { city: true } },
  player: { select: { rivalaId: true } },
  roles: { include: { role: { select: { key: true, name: true } } } },
} satisfies Prisma.UserInclude;

type ListedUser = Prisma.UserGetPayload<{ include: typeof listInclude }>;

function toDto(u: ListedUser) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    phone: u.phone,
    status: u.status,
    fullName: u.profile?.fullName ?? null,
    avatarUrl: u.profile?.avatarUrl ?? null,
    city: u.profile?.city?.name ?? null,
    rivalaId: u.player?.rivalaId ?? null,
    roles: u.roles.map((r) => ({ key: r.role.key, name: r.role.name })),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    suspendedReason: u.suspendedReason,
    createdAt: u.createdAt.toISOString(),
  };
}

export async function listUsers(query: UserListQuery) {
  const where = whereFor(query);
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, include: listInclude, orderBy: { createdAt: 'desc' }, ...skipTake(query) }),
    prisma.user.count({ where }),
  ]);
  return { items: items.map(toDto), total };
}

export async function getUser(id: string) {
  const user = await prisma.user.findFirst({ where: { id, deletedAt: null }, include: listInclude });
  if (!user) throw notFound('User');
  const sessions = await prisma.session.count({ where: { userId: id, expiresAt: { gt: new Date() } } });
  const activity = await prisma.auditLog.findMany({
    where: { OR: [{ entityId: id }, { actorId: id }] },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return {
    ...toDto(user),
    dateOfBirth: user.profile?.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    activeSessions: sessions,
    activity: activity.map((a) => ({ id: a.id, action: a.action, entity: a.entity, createdAt: a.createdAt.toISOString() })),
  };
}

/** Throws when the change would leave the platform without an active super administrator. */
async function assertSuperAdminRemains(tx: Tx, losingUserIds: string[]) {
  const remaining = await tx.user.count({
    where: {
      id: { notIn: losingUserIds },
      status: 'ACTIVE',
      deletedAt: null,
      roles: { some: { role: { key: SUPER_ADMIN_ROLE } } },
    },
  });
  if (remaining === 0) {
    throw conflict('LAST_SUPER_ADMIN', 'The platform must keep at least one active Super Administrator.');
  }
}

async function isSuperAdmin(tx: Tx, userId: string) {
  return (await tx.userRole.count({ where: { userId, role: { key: SUPER_ADMIN_ROLE } } })) > 0;
}

export async function setUserRoles(actor: Actor, userId: string, roleKeys: string[]) {
  const keys = [...new Set(roleKeys)];
  const touchesSuper = keys.includes(SUPER_ADMIN_ROLE);
  let changed = false;
  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id: userId, deletedAt: null }, include: { roles: { include: { role: true } } } });
    if (!user) throw notFound('User');
    const current = user.roles.map((r) => r.role.key).sort();
    const hadSuper = current.includes(SUPER_ADMIN_ROLE);
    if ((touchesSuper || hadSuper) && !actor.roles.includes(SUPER_ADMIN_ROLE)) {
      throw forbidden('Only a Super Administrator can grant or remove that role.');
    }
    if (hadSuper && !touchesSuper) await assertSuperAdminRemains(tx, [userId]);

    const roles = await tx.role.findMany({ where: { key: { in: keys } } });
    if (roles.length !== keys.length) throw notFound('Role');
    await tx.userRole.deleteMany({ where: { userId } });
    await tx.userRole.createMany({ data: roles.map((r) => ({ userId, roleId: r.id })) });
    if (keys.slice().sort().join() !== current.join()) {
      const names = roles.map((r) => r.name).sort().join(', ');
      await notify(tx, userId, {
        type: 'account.roles_changed',
        title: 'Your roles were updated',
        body: `An administrator changed your roles. You now have: ${names}.`,
        data: { roles: names },
      });
      changed = true;
    }
    await writeAudit(tx, {
      actorId: actor.id, ip: actor.ip, action: 'user.roles', entity: 'User', entityId: userId,
      before: { roles: current }, after: { roles: keys.sort() },
    });
    return { roles: keys };
  });
  if (changed) await announce(userId);
  return result;
}

export async function suspendUsers(actor: Actor, ids: string[], reason?: string) {
  return prisma.$transaction(async (tx) => {
    const users = await tx.user.findMany({ where: { id: { in: ids }, deletedAt: null, status: 'ACTIVE' } });
    if (ids.length === 1 && users.length === 0) {
      const exists = await tx.user.count({ where: { id: ids[0], deletedAt: null } });
      if (!exists) throw notFound('User');
    }
    const superAdminTargets: string[] = [];
    for (const u of users) {
      if (await isSuperAdmin(tx, u.id)) {
        if (!actor.roles.includes(SUPER_ADMIN_ROLE)) throw forbidden('Only a Super Administrator can suspend another Super Administrator.');
        superAdminTargets.push(u.id);
      }
    }
    if (superAdminTargets.length) await assertSuperAdminRemains(tx, superAdminTargets);
    const now = new Date();
    for (const u of users) {
      await tx.user.update({ where: { id: u.id }, data: { status: 'SUSPENDED', suspendedAt: now, suspendedReason: reason ?? null } });
      await tx.session.deleteMany({ where: { userId: u.id } });
      await writeAudit(tx, {
        actorId: actor.id, ip: actor.ip, action: 'user.suspend', entity: 'User', entityId: u.id,
        before: { status: u.status }, after: { status: 'SUSPENDED', reason: reason ?? null },
      });
    }
    return { suspended: users.length };
  });
}

export async function restoreUser(actor: Actor, id: string) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id, deletedAt: null } });
    if (!user) throw notFound('User');
    if (user.status === 'ACTIVE') return { restored: false };
    await tx.user.update({ where: { id }, data: { status: 'ACTIVE', suspendedAt: null, suspendedReason: null } });
    await notify(tx, id, {
      type: 'account.restored',
      title: 'Your account is active again',
      body: 'An administrator restored your account. Welcome back.',
    });
    await writeAudit(tx, {
      actorId: actor.id, ip: actor.ip, action: 'user.restore', entity: 'User', entityId: id,
      before: { status: user.status, reason: user.suspendedReason }, after: { status: 'ACTIVE' },
    });
    return { restored: true };
  });
}

export async function exportUsersCsv(query: Omit<UserListQuery, 'page' | 'pageSize'>): Promise<string> {
  const users = await prisma.user.findMany({ where: whereFor(query), include: listInclude, orderBy: { createdAt: 'desc' }, take: 50_000 });
  const header = 'rivalaId,username,email,status,roles,createdAt';
  const rows = users.map((u) =>
    [u.player?.rivalaId ?? '', u.username, u.email, u.status, u.roles.map((r) => r.role.key).join('|'), u.createdAt.toISOString()]
      .map(csvEscape)
      .join(','),
  );
  return [header, ...rows].join('\n');
}
