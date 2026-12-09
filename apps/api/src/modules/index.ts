import type { FastifyInstance } from 'fastify';
import { adminUserRoutes } from './users/routes';
import { adminRoleRoutes } from './roles/routes';
import { adminAuditRoutes } from './audit/routes';
import { adminSportRoutes, publicSportRoutes } from './sports/routes';
import { adminLocationRoutes, publicLocationRoutes } from './locations/routes';
import { adminSettingsRoutes, publicSettingsRoutes } from './settings/routes';
import { adminDashboardRoutes, publicHomeRoutes } from './home/routes';
import { notificationRoutes } from './notifications/routes';
import { adminSeasonRoutes, publicSeasonRoutes } from './seasons/routes';
import { meMediaRoutes } from './media/routes';
import { adminPlayerRoutes, mePlayerRoutes, publicPlayerRoutes } from './players/routes';
import { adminRankingRoutes, publicRankingRoutes } from './rankings/routes';
import { adminTeamRoutes, meTeamRoutes, publicTeamRoutes } from './teams/routes';

/** Registers every feature module under /api/v1. */
export async function registerModules(v1: FastifyInstance) {
  await v1.register(publicSportRoutes);
  await v1.register(publicLocationRoutes);
  await v1.register(publicSettingsRoutes);
  await v1.register(publicHomeRoutes);
  await v1.register(notificationRoutes);
  await v1.register(publicSeasonRoutes);
  await v1.register(meMediaRoutes);
  await v1.register(publicPlayerRoutes);
  await v1.register(mePlayerRoutes);
  await v1.register(publicRankingRoutes);
  await v1.register(publicTeamRoutes);
  await v1.register(meTeamRoutes);

  await v1.register(
    async (admin) => {
      await admin.register(adminUserRoutes);
      await admin.register(adminRoleRoutes);
      await admin.register(adminAuditRoutes);
      await admin.register(adminSportRoutes);
      await admin.register(adminLocationRoutes);
      await admin.register(adminSettingsRoutes);
      await admin.register(adminDashboardRoutes);
      await admin.register(adminSeasonRoutes);
      await admin.register(adminPlayerRoutes);
      await admin.register(adminRankingRoutes);
      await admin.register(adminTeamRoutes);
    },
    { prefix: '/admin' },
  );
}
