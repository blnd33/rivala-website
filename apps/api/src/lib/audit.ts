import type { Tx } from '../db';
import type { Prisma } from '../generated/prisma/client';

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}

const SECRET_KEY = /password|token|secret|hash/i;

/** Copies a value as plain JSON, replacing anything under a secret-looking key. */
const json = (v: unknown) =>
  v === undefined || v === null
    ? undefined
    : (JSON.parse(JSON.stringify(v), (key, value) => (key && SECRET_KEY.test(key) ? '[redacted]' : value)) as Prisma.InputJsonValue);

/** Write an audit row inside the same transaction as the change it records. */
export async function writeAudit(tx: Tx, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      before: json(entry.before),
      after: json(entry.after),
      ip: entry.ip ?? null,
    },
  });
}
