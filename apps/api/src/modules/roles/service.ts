import { DEFAULT_ROLES, PERMISSIONS, PERMISSION_KEYS, SUPER_ADMIN_ROLE } from '@rivala/shared';
import type { Db, Tx } from '../../db';
import { AppError, conflict, notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';

/**
 * Makes the Permission table match the code's permission list and ensures every
 * default role exists. Default roles keep admin edits to their permissions; only
 * missing roles are created with their default set.
 */
export async function syncRolesAndPermissions(db: Db): Promise<void> {
  for (const p of PERMISSIONS) {
    await db.permission.upsert({
      where: { key: p.key },
      update: { module: p.module, description: p.description },
      create: { key: p.key, module: p.module, description: p.description },
    });
  }
  await db.permission.deleteMany({ where: { key: { notIn: PERMISSION_KEYS } } });

  const allPermissions = await db.permission.findMany();
  const idByKey = new Map(allPermissions.map((p) => [p.key, p.id]));

  for (const role of DEFAULT_ROLES) {
    const existing = await db.role.findUnique({ where: { key: role.key } });
    if (existing) continue;
    const keys = role.permissions === '*' ? [] : role.permissions;
    await db.role.create({
      data: {
        key: role.key,
        name: role.name,
        description: role.description,
        isSystem: true,
        permissions: { create: keys.map((k) => ({ permissionId: idByKey.get(k)! })) },
      },
    });
  }
}

/** Effective permission keys for a set of role keys. Super admins get everything. */
export async function permissionsForRoles(db: Db | Tx, roleKeys: string[]): Promise<string[]> {
  if (roleKeys.includes(SUPER_ADMIN_ROLE)) return [...PERMISSION_KEYS];
  if (roleKeys.length === 0) return [];
  const rows = await db.rolePermission.findMany({
    where: { role: { key: { in: roleKeys } } },
    select: { permission: { select: { key: true } } },
  });
  return [...new Set(rows.map((r) => r.permission.key))].sort();
}

export async function listRoles(db: Db) {
  const roles = await db.role.findMany({
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } },
  });
  return roles.map((r) => ({
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    userCount: r._count.users,
    permissions: r.key === SUPER_ADMIN_ROLE ? [...PERMISSION_KEYS] : r.permissions.map((p) => p.permission.key).sort(),
  }));
}

function assertKnownPermissions(keys: string[]) {
  const unknown = keys.filter((k) => !(PERMISSION_KEYS as string[]).includes(k));
  if (unknown.length) throw new AppError(400, 'UNKNOWN_PERMISSION', `Unknown permissions: ${unknown.join(', ')}`);
}

export async function createRole(
  db: Db,
  actor: { id: string; ip?: string },
  input: { key: string; name: string; description?: string; permissions: string[] },
) {
  assertKnownPermissions(input.permissions);
  return db.$transaction(async (tx) => {
    if (await tx.role.findUnique({ where: { key: input.key } })) throw conflict('ROLE_EXISTS', 'A role with this key already exists.');
    const perms = await tx.permission.findMany({ where: { key: { in: input.permissions } } });
    const role = await tx.role.create({
      data: {
        key: input.key,
        name: input.name,
        description: input.description ?? null,
        permissions: { create: perms.map((p) => ({ permissionId: p.id })) },
      },
    });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'role.create', entity: 'Role', entityId: role.id, after: input });
    return role;
  });
}

export async function updateRole(
  db: Db,
  actor: { id: string; ip?: string },
  id: string,
  input: { name?: string; description?: string; permissions?: string[] },
) {
  if (input.permissions) assertKnownPermissions(input.permissions);
  return db.$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { id }, include: { permissions: { include: { permission: true } } } });
    if (!role) throw notFound('Role');
    if (role.key === SUPER_ADMIN_ROLE && input.permissions) {
      throw conflict('SYSTEM_ROLE', 'The Super Administrator always has every permission.');
    }
    const before = { name: role.name, description: role.description, permissions: role.permissions.map((p) => p.permission.key) };
    if (input.permissions) {
      const perms = await tx.permission.findMany({ where: { key: { in: input.permissions } } });
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.rolePermission.createMany({ data: perms.map((p) => ({ roleId: id, permissionId: p.id })) });
    }
    const updated = await tx.role.update({
      where: { id },
      data: { name: input.name ?? role.name, description: input.description ?? role.description },
    });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'role.update', entity: 'Role', entityId: id, before, after: input });
    return updated;
  });
}

export async function deleteRole(db: Db, actor: { id: string; ip?: string }, id: string) {
  return db.$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
    if (!role) throw notFound('Role');
    if (role.isSystem) throw conflict('SYSTEM_ROLE', 'Default roles cannot be deleted.');
    if (role._count.users > 0) throw conflict('ROLE_IN_USE', 'Remove this role from all users before deleting it.');
    await tx.role.delete({ where: { id } });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'role.delete', entity: 'Role', entityId: id, before: { key: role.key, name: role.name } });
  });
}
