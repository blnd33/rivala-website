import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Tests share one database, so files run one after another.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgresql://rivala:rivala_dev@localhost:5433/rivala_test',
      SESSION_SECRET: 'test-secret-test-secret-test-secret',
      WEB_ORIGIN: 'http://localhost:3000',
      LOG_LEVEL: 'silent',
      MEDIA_DIR: join(tmpdir(), 'rivala-test-media'),
    },
  },
});
