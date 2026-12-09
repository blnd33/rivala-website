import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Public origin(s) of the web app, comma separated. Used for CORS, CSRF origin checks and email links. */
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  LOG_LEVEL: z.string().default('info'),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).default(30),
  RATE_LIMIT_MAX: z.coerce.number().int().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().default(10),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('RIVALA <no-reply@rivala.app>'),
  /** Folder uploaded images are written to. In Docker it is the `media` volume Nginx serves. */
  MEDIA_DIR: z.string().default('./media'),
  /** URL path (or full URL, e.g. a CDN) the media folder is served at. */
  MEDIA_PUBLIC_URL: z.string().default('/media'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

export const config = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  webOrigins: parsed.data.WEB_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
  get primaryWebOrigin(): string {
    return this.webOrigins[0];
  },
};

// Tests hammer the login route from one IP; keep the production default elsewhere.
if (config.isTest) {
  config.AUTH_RATE_LIMIT_MAX = 10_000;
  config.RATE_LIMIT_MAX = 100_000;
}
