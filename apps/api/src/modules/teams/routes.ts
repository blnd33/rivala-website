import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  captainHandoverSchema,
  invitationCreateSchema,
  joinRequestSchema,
  paginationSchema,
  teamCreateSchema,
  teamListQuerySchema,
  teamMemberUpdateSchema,
  teamUpdateSchema,
} from '@rivala/shared';
import { ok, paged } from '../../lib/http';
import { writeAudit } from '../../lib/audit';
import { requireAuth, requirePermission } from '../../plugins/auth';
import { readUpload, uploadRateLimit } from '../media/routes';
import { removeImage, replaceImage, type ImageTarget } from '../media/service';
import * as teams from './service';

const idParams = z.object({ id: z.string().uuid() });
const memberParams = idParams.extend({ memberId: z.string().uuid() });

const viewerOf = (req: FastifyRequest): teams.Viewer => ({ id: req.user!.id, permissions: req.user!.permissions, ip: req.ip });

function teamImage(teamId: string, field: 'logoUrl' | 'coverUrl', viewer: teams.Viewer): ImageTarget {
  return {
    read: async (tx) => {
      const t = await tx.team.findUnique({ where: { id: teamId }, select: { logoUrl: true, coverUrl: true } });
      return t?.[field] ?? null;
    },
    write: async (tx, url) => {
      await tx.team.update({ where: { id: teamId }, data: { [field]: url } });
    },
    after: (tx, change) =>
      writeAudit(tx, { actorId: viewer.id, ip: viewer.ip, action: `team.${field === 'logoUrl' ? 'logo' : 'cover'}`, entity: 'Team', entityId: teamId, before: change.before, after: change.after }),
  };
}

export const publicTeamRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['teams'];
  app.get('/teams', { schema: { tags, querystring: teamListQuerySchema } }, async (req) => {
    const { items, total } = await teams.listTeams(req.query);
    return paged(items, total, req.query);
  });
  app.get('/teams/:slug', { schema: { tags, params: z.object({ slug: z.string().max(80) }) } }, async (req) =>
    ok(await teams.getTeam(req.params.slug, req.user ? { id: req.user.id, permissions: req.user.permissions } : null)),
  );
};

export const meTeamRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['teams'];
  const auth = { preHandler: requireAuth };

  app.get('/me/teams', { schema: { tags }, ...auth }, async (req) => ok(await teams.myTeams(viewerOf(req))));
  app.post('/teams', { schema: { tags, body: teamCreateSchema }, ...auth }, async (req, reply) => {
    reply.code(201);
    return ok(await teams.createTeam(viewerOf(req), req.body));
  });
  app.patch('/teams/:id', { schema: { tags, params: idParams, body: teamUpdateSchema }, ...auth }, async (req) =>
    ok(await teams.updateTeam(viewerOf(req), req.params.id, req.body)),
  );
  app.delete('/teams/:id', { schema: { tags, params: idParams }, ...auth }, async (req) => ok(await teams.archiveTeam(viewerOf(req), req.params.id)));

  for (const [route, field, slot] of [
    ['logo', 'logoUrl', 'TEAM_LOGO'],
    ['cover', 'coverUrl', 'TEAM_COVER'],
  ] as const) {
    app.post(`/teams/:id/${route}`, { schema: { tags, params: idParams }, ...auth, config: uploadRateLimit }, async (req) => {
      const viewer = viewerOf(req);
      await teams.assertManager(viewer, req.params.id);
      const bytes = await readUpload(req);
      return ok(await replaceImage({ ownerUserId: viewer.id, slot, bytes, target: teamImage(req.params.id, field, viewer) }));
    });
    app.delete(`/teams/:id/${route}`, { schema: { tags, params: idParams }, ...auth }, async (req) => {
      const viewer = viewerOf(req);
      await teams.assertManager(viewer, req.params.id);
      return ok(await removeImage(teamImage(req.params.id, field, viewer)));
    });
  }

  app.post('/teams/:id/invitations', { schema: { tags, params: idParams, body: invitationCreateSchema }, ...auth }, async (req, reply) => {
    reply.code(201);
    return ok(await teams.invite(viewerOf(req), req.params.id, req.body));
  });
  app.post('/teams/:id/requests', { schema: { tags, params: idParams, body: joinRequestSchema }, ...auth }, async (req, reply) => {
    reply.code(201);
    return ok(await teams.requestToJoin(viewerOf(req), req.params.id, req.body));
  });
  app.post('/team-invitations/:id/accept', { schema: { tags, params: idParams }, ...auth }, async (req) => ok(await teams.respond(viewerOf(req), req.params.id, 'accept')));
  app.post('/team-invitations/:id/reject', { schema: { tags, params: idParams }, ...auth }, async (req) => ok(await teams.respond(viewerOf(req), req.params.id, 'reject')));
  app.post('/team-invitations/:id/cancel', { schema: { tags, params: idParams }, ...auth }, async (req) => ok(await teams.cancel(viewerOf(req), req.params.id)));

  app.patch('/teams/:id/members/:memberId', { schema: { tags, params: memberParams, body: teamMemberUpdateSchema }, ...auth }, async (req) =>
    ok(await teams.updateMember(viewerOf(req), req.params.id, req.params.memberId, req.body)),
  );
  app.delete('/teams/:id/members/:memberId', { schema: { tags, params: memberParams }, ...auth }, async (req) =>
    ok(await teams.removeMember(viewerOf(req), req.params.id, req.params.memberId)),
  );
  app.post('/teams/:id/leave', { schema: { tags, params: idParams }, ...auth }, async (req) => ok(await teams.leave(viewerOf(req), req.params.id)));
  app.post('/teams/:id/captain', { schema: { tags, params: idParams, body: captainHandoverSchema }, ...auth }, async (req) =>
    ok(await teams.handOver(viewerOf(req), req.params.id, req.body.memberId)),
  );
};

export const adminTeamRoutes: FastifyPluginAsyncZod = async (app) => {
  const guard = requirePermission('teams.write');
  const tags = ['admin: teams'];
  app.get(
    '/teams',
    { schema: { tags, querystring: paginationSchema.extend({ q: z.string().trim().max(80).optional(), sport: z.string().max(80).optional() }) }, onRequest: guard },
    async (req) => {
      const { items, total } = await teams.adminListTeams(req.query);
      return paged(items, total, req.query);
    },
  );
  app.post('/teams/:id/members', { schema: { tags, params: idParams, body: z.object({ rivalaId: z.string().trim().regex(/^RVL-\d{6,}$/i) }) }, onRequest: guard }, async (req, reply) => {
    reply.code(201);
    return ok(await teams.adminAddMember(viewerOf(req), req.params.id, req.body.rivalaId));
  });
};
