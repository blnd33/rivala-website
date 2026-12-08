// Local development PostgreSQL using real binaries from the embedded-postgres package.
// Production uses the postgres:17 Docker image instead (see docker-compose.yml).
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const port = Number(process.env.DEV_DB_PORT ?? 5433);
const dataDir = resolve(process.env.DEV_DB_DIR ?? '.pgdata');
const user = 'rivala';
const password = process.env.DEV_DB_PASSWORD ?? 'rivala_dev';

const pg = new EmbeddedPostgres({ databaseDir: dataDir, user, password, port, persistent: true });

const fresh = !existsSync(resolve(dataDir, 'PG_VERSION'));
if (fresh) await pg.initialise();
await pg.start();

for (const db of ['rivala', 'rivala_test']) {
  try {
    await pg.createDatabase(db);
    console.log(`Created database ${db}`);
  } catch (err) {
    if (!String(err?.message ?? err).includes('already exists')) throw err;
  }
}

console.log(`Postgres ready on ${port} (user ${user}, data ${dataDir})`);
console.log(`DATABASE_URL=postgresql://${user}:${password}@localhost:${port}/rivala`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
