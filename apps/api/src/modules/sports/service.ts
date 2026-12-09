import type { SportInput } from '@rivala/shared';
import { prisma, type Prisma, type Tx } from '../../db';
import { conflict, notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';

type Actor = { id: string; ip?: string };

const detailInclude = {
  rules: { orderBy: { sortOrder: 'asc' } },
  statDefinitions: { orderBy: { sortOrder: 'asc' } },
  registrationFields: { orderBy: { sortOrder: 'asc' } },
  rankingRules: { where: { active: true }, take: 1, orderBy: { createdAt: 'desc' } },
} satisfies Prisma.SportInclude;

type SportWithDetail = Prisma.SportGetPayload<{ include: typeof detailInclude }>;

export function toSportDto(s: { id: string; name: string; slug: string; type: string; teamSize: number; icon: string; coverUrl: string | null; description: string | null }) {
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    type: s.type as 'INDIVIDUAL' | 'DOUBLES' | 'TEAM',
    teamSize: s.teamSize,
    icon: s.icon,
    coverUrl: s.coverUrl,
    description: s.description,
  };
}

function toDetail(s: SportWithDetail) {
  const rule = s.rankingRules[0];
  return {
    ...toSportDto(s),
    enabled: s.enabled,
    sortOrder: s.sortOrder,
    scoringSchema: s.scoringSchema,
    eventTypes: s.eventTypes,
    rules: s.rules.map((r) => ({ id: r.id, title: r.title, body: r.body })),
    statDefinitions: s.statDefinitions.map((d) => ({ key: d.key, label: d.label, unit: d.unit })),
    registrationFields: s.registrationFields.map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options, required: f.required })),
    ranking: rule
      ? { method: rule.method, parameters: rule.parameters, minMatches: rule.minMatches, countFriendlies: rule.countFriendlies }
      : null,
  };
}

export async function listPublicSports() {
  const sports = await prisma.sport.findMany({ where: { enabled: true, deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  return sports.map(toSportDto);
}

export async function getPublicSport(slug: string) {
  const sport = await prisma.sport.findFirst({ where: { slug, enabled: true, deletedAt: null }, include: detailInclude });
  if (!sport) throw notFound('Sport');
  return toDetail(sport);
}

export async function listAdminSports() {
  const sports = await prisma.sport.findMany({
    where: { deletedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: { ...detailInclude, _count: { select: { playerSports: true, teams: true, tournaments: true, matches: true } } },
  });
  return sports.map((s) => ({ ...toDetail(s), counts: s._count }));
}

export async function getAdminSport(id: string) {
  const sport = await prisma.sport.findFirst({ where: { id, deletedAt: null }, include: detailInclude });
  if (!sport) throw notFound('Sport');
  return toDetail(sport);
}

async function writeChildren(tx: Tx, sportId: string, input: SportInput) {
  if (input.rules !== undefined) {
    await tx.sportRule.deleteMany({ where: { sportId } });
    if (input.rules.trim()) await tx.sportRule.create({ data: { sportId, title: 'Official rules', body: input.rules } });
  }
  if (input.statDefinitions) {
    await tx.sportStatDefinition.deleteMany({ where: { sportId } });
    await tx.sportStatDefinition.createMany({
      data: input.statDefinitions.map((d, i) => ({ sportId, key: d.key, label: d.label, unit: d.unit ?? null, sortOrder: i })),
    });
  }
  if (input.registrationFields) {
    await tx.sportRegistrationField.deleteMany({ where: { sportId } });
    await tx.sportRegistrationField.createMany({
      data: input.registrationFields.map((f, i) => ({ sportId, key: f.key, label: f.label, type: f.type, options: f.options, required: f.required, sortOrder: i })),
    });
  }
  if (input.ranking) {
    await tx.rankingRule.updateMany({ where: { sportId, active: true }, data: { active: false } });
    await tx.rankingRule.create({
      data: {
        sportId,
        method: input.ranking.method,
        parameters: input.ranking.parameters as Prisma.InputJsonValue,
        minMatches: input.ranking.minMatches,
        countFriendlies: input.ranking.countFriendlies,
      },
    });
  }
}

function sportData(input: SportInput) {
  return {
    name: input.name,
    slug: input.slug,
    type: input.type,
    teamSize: input.teamSize,
    icon: input.icon,
    coverUrl: input.coverUrl || null,
    description: input.description ?? null,
    // Optional fields left out of an update keep their stored value.
    ...(input.scoringSchema !== undefined ? { scoringSchema: input.scoringSchema as Prisma.InputJsonValue } : {}),
    ...(input.eventTypes !== undefined ? { eventTypes: input.eventTypes as Prisma.InputJsonValue } : {}),
    sortOrder: input.sortOrder,
    enabled: input.enabled,
  };
}

async function assertSlugFree(tx: Tx, slug: string, exceptId?: string) {
  const clash = await tx.sport.findFirst({ where: { slug, ...(exceptId ? { NOT: { id: exceptId } } : {}) } });
  if (clash) throw conflict('SLUG_TAKEN', 'Another sport already uses this URL slug.');
}

export async function createSport(actor: Actor, input: SportInput) {
  return prisma.$transaction(async (tx) => {
    await assertSlugFree(tx, input.slug);
    const sport = await tx.sport.create({ data: sportData(input) });
    await writeChildren(tx, sport.id, input);
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'sport.create', entity: 'Sport', entityId: sport.id, after: input });
    return { id: sport.id, slug: sport.slug };
  });
}

export async function updateSport(actor: Actor, id: string, input: SportInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.sport.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw notFound('Sport');
    await assertSlugFree(tx, input.slug, id);
    await tx.sport.update({ where: { id }, data: sportData(input) });
    await writeChildren(tx, id, input);
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'sport.update', entity: 'Sport', entityId: id, before: existing, after: input });
    return { id, slug: input.slug };
  });
}

export async function setSportEnabled(actor: Actor, id: string, enabled: boolean) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.sport.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw notFound('Sport');
    await tx.sport.update({ where: { id }, data: { enabled } });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: enabled ? 'sport.enable' : 'sport.disable', entity: 'Sport', entityId: id, before: { enabled: existing.enabled }, after: { enabled } });
    return { id, enabled };
  });
}

/** Soft delete: the sport disappears everywhere, but its matches and rankings remain for history. */
export async function removeSport(actor: Actor, id: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.sport.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw notFound('Sport');
    // Free the slug so a new sport can reuse it later.
    await tx.sport.update({ where: { id }, data: { deletedAt: new Date(), enabled: false, slug: `${existing.slug}--removed-${Date.now()}` } });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'sport.remove', entity: 'Sport', entityId: id, before: { slug: existing.slug, name: existing.name } });
    return { removed: true };
  });
}
