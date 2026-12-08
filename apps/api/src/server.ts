import { buildApp } from './app';
import { config } from './config';
import { prisma } from './db';
import { syncRolesAndPermissions } from './modules/roles/service';

const app = await buildApp();

// Keep the permission table in step with the code on every boot.
await syncRolesAndPermissions(prisma);

try {
  await app.listen({ port: config.PORT, host: config.HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}
