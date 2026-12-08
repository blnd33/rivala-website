import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { cityInputSchema, countryInputSchema } from '@rivala/shared';
import { prisma } from '../../db';
import { ok } from '../../lib/http';
import { conflict, notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';
import { actorOf, requirePermission } from '../../plugins/auth';
import { clearHomeCacheOnWrite } from '../home/service';

const idParams = z.object({ id: z.string().uuid() });

export const publicLocationRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['locations'];
  app.get('/countries', { schema: { tags } }, async () =>
    ok(await prisma.country.findMany({ where: { enabled: true }, orderBy: { name: 'asc' }, select: { id: true, name: true, code: true } })),
  );
  app.get('/cities', { schema: { tags, querystring: z.object({ countryId: z.string().uuid().optional() }) } }, async (req) =>
    ok(
      await prisma.city.findMany({
        where: { enabled: true, country: { enabled: true }, ...(req.query.countryId ? { countryId: req.query.countryId } : {}) },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true, countryId: true },
      }),
    ),
  );
};

export const adminLocationRoutes: FastifyPluginAsyncZod = async (app) => {
  const guard = requirePermission('locations.write');
  app.addHook('onSend', clearHomeCacheOnWrite);
  const tags = ['admin: locations'];

  app.get('/countries', { schema: { tags }, onRequest: guard }, async () => {
    const rows = await prisma.country.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { cities: true } } } });
    return ok(rows.map((c) => ({ id: c.id, name: c.name, code: c.code, enabled: c.enabled, cityCount: c._count.cities })));
  });

  app.post('/countries', { schema: { tags, body: countryInputSchema }, onRequest: guard }, async (req, reply) => {
    if (await prisma.country.findUnique({ where: { code: req.body.code } })) throw conflict('CODE_TAKEN', 'This country code already exists.');
    const country = await prisma.$transaction(async (tx) => {
      const c = await tx.country.create({ data: req.body });
      await writeAudit(tx, { actorId: req.user!.id, ip: req.ip, action: 'country.create', entity: 'Country', entityId: c.id, after: req.body });
      return c;
    });
    reply.code(201);
    return ok(country);
  });

  app.patch('/countries/:id', { schema: { tags, params: idParams, body: countryInputSchema.partial() }, onRequest: guard }, async (req) => {
    const actor = actorOf(req);
    return ok(
      await prisma.$transaction(async (tx) => {
        const before = await tx.country.findUnique({ where: { id: req.params.id } });
        if (!before) throw notFound('Country');
        const c = await tx.country.update({ where: { id: req.params.id }, data: req.body });
        await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'country.update', entity: 'Country', entityId: c.id, before, after: req.body });
        return c;
      }),
    );
  });

  app.delete('/countries/:id', { schema: { tags, params: idParams }, onRequest: guard }, async (req) => {
    const actor = actorOf(req);
    await prisma.$transaction(async (tx) => {
      const c = await tx.country.findUnique({ where: { id: req.params.id }, include: { _count: { select: { cities: true, profiles: true, teams: true, venues: true } } } });
      if (!c) throw notFound('Country');
      if (Object.values(c._count).some((n) => n > 0)) throw conflict('IN_USE', 'This country still has cities, players, teams or venues.');
      await tx.country.delete({ where: { id: c.id } });
      await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'country.delete', entity: 'Country', entityId: c.id, before: { name: c.name, code: c.code } });
    });
    return ok({ deleted: true });
  });

  app.get('/cities', { schema: { tags, querystring: z.object({ countryId: z.string().uuid().optional() }) }, onRequest: guard }, async (req) => {
    const rows = await prisma.city.findMany({
      where: req.query.countryId ? { countryId: req.query.countryId } : {},
      orderBy: { name: 'asc' },
      include: { country: { select: { name: true } }, _count: { select: { profiles: true, teams: true, venues: true, tournaments: true } } },
    });
    return ok(
      rows.map((c) => ({
        id: c.id, name: c.name, slug: c.slug, enabled: c.enabled, countryId: c.countryId, country: c.country.name,
        usage: c._count.profiles + c._count.teams + c._count.venues + c._count.tournaments,
      })),
    );
  });

  app.post('/cities', { schema: { tags, body: cityInputSchema }, onRequest: guard }, async (req, reply) => {
    if (await prisma.city.findUnique({ where: { slug: req.body.slug } })) throw conflict('SLUG_TAKEN', 'Another city already uses this slug.');
    if (!(await prisma.country.findUnique({ where: { id: req.body.countryId } }))) throw notFound('Country');
    const city = await prisma.$transaction(async (tx) => {
      const c = await tx.city.create({ data: req.body });
      await writeAudit(tx, { actorId: req.user!.id, ip: req.ip, action: 'city.create', entity: 'City', entityId: c.id, after: req.body });
      return c;
    });
    reply.code(201);
    return ok(city);
  });

  app.patch('/cities/:id', { schema: { tags, params: idParams, body: cityInputSchema.partial() }, onRequest: guard }, async (req) => {
    const actor = actorOf(req);
    return ok(
      await prisma.$transaction(async (tx) => {
        const before = await tx.city.findUnique({ where: { id: req.params.id } });
        if (!before) throw notFound('City');
        if (req.body.slug && req.body.slug !== before.slug && (await tx.city.findUnique({ where: { slug: req.body.slug } }))) {
          throw conflict('SLUG_TAKEN', 'Another city already uses this slug.');
        }
        const c = await tx.city.update({ where: { id: req.params.id }, data: req.body });
        await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'city.update', entity: 'City', entityId: c.id, before, after: req.body });
        return c;
      }),
    );
  });

  app.delete('/cities/:id', { schema: { tags, params: idParams }, onRequest: guard }, async (req) => {
    const actor = actorOf(req);
    await prisma.$transaction(async (tx) => {
      const c = await tx.city.findUnique({
        where: { id: req.params.id },
        include: { _count: { select: { profiles: true, teams: true, venues: true, tournaments: true } } },
      });
      if (!c) throw notFound('City');
      if (Object.values(c._count).some((n) => n > 0)) {
        throw conflict('IN_USE', 'Players, teams, venues or tournaments are linked to this city. Disable it instead.');
      }
      await tx.city.delete({ where: { id: c.id } });
      await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'city.delete', entity: 'City', entityId: c.id, before: { name: c.name, slug: c.slug } });
    });
    return ok({ deleted: true });
  });
};
