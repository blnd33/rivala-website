# RIVALA

**Two Rivals. One Arena.** A sports ranking and tournament platform, launching in Kurdistan and built to grow across Iraq and beyond. Developed by CODA Agency.

This repository holds the whole platform:

| Path | What it is |
|---|---|
| `apps/api` | REST API (Fastify 5, Prisma 7, PostgreSQL 17) at `/api/v1`, OpenAPI docs at `/api/docs`, live updates over WebSocket at `/api/v1/ws` |
| `apps/web` | Next.js 16 website: public site, sign-in pages and the admin panel at `/admin` |
| `packages/shared` | Validation schemas, permission keys and locales shared by both apps |
| `docker/` | Dockerfiles, Nginx config and the backup script used by `docker-compose.yml` |
| `docs/` | Design spec, implementation plan and [database reference](docs/database.md) |

The API is the only place where permissions are enforced; the website is its first client, and future mobile apps will use the same API with bearer tokens.

---

## Local development

**Requires:** Node.js 22 or newer and npm. You don't need Docker or a separate PostgreSQL install: `npm run db:dev` runs real PostgreSQL binaries from npm.

```bash
npm install
```

Start the database and leave it running in its own terminal. It listens on port 5433 and creates the databases `rivala` and `rivala_test`:

```bash
npm run db:dev
```

Copy the example settings for both apps:

```bash
cp apps/api/.env.example apps/api/.env
```

```bash
cp apps/web/.env.example apps/web/.env.local
```

Create the tables, load the platform defaults (roles, sports, cities, feature flags, settings) and, optionally, demo content:

```bash
npm run db:migrate
```

```bash
npm run db:bootstrap
```

```bash
npm run db:seed:demo
```

The demo seed prints a demo player's sign-in at the end. Set `DEMO_PASSWORD` in `apps/api/.env` to choose the password. Remove all demo rows later with `npm run db:purge:demo`.

Create your Super Administrator. You'll be asked for email, username and password (12 characters or more):

```bash
npm run admin:create
```

Run the API (port 4000) and the website (port 3000) in two terminals:

```bash
npm run dev:api
```

```bash
npm run dev:web
```

Open http://localhost:3000. The admin panel is at http://localhost:3000/admin and the API docs at http://localhost:4000/api/docs.

> **Linux as root:** PostgreSQL refuses to run as root, so `db:dev` runs it as the `postgres` system user. That user must be able to write the data folder. If you see "Permission denied", point `DEV_DB_DIR` at a folder it owns, e.g. `DEV_DB_DIR=/var/tmp/rivala-pgdata`.

### Tests and checks

The API tests use the `rivala_test` database, so `npm run db:dev` must be running. Apply migrations to the test database once first:

```bash
DATABASE_URL=postgresql://rivala:rivala_dev@localhost:5433/rivala_test npx -w @rivala/api prisma migrate deploy
```

```bash
npm test
```

```bash
npm test -w @rivala/web
```

```bash
npm run build
```

### Useful scripts

| Command | Does |
|---|---|
| `npm run db:dev` | Starts local PostgreSQL on port 5433 (`DEV_DB_PORT`, `DEV_DB_DIR`, `DEV_DB_PASSWORD` override it) |
| `npm run db:migrate` | Creates and applies migrations after editing `apps/api/prisma/schema.prisma` |
| `npm run db:bootstrap` | Loads platform defaults. Safe to re-run: it never overwrites edited rows, but it re-adds default cities or categories that were deleted |
| `npm run db:seed:demo` / `db:purge:demo` | Loads or removes demo content (refuses to run with `NODE_ENV=production`) |
| `npm run admin:create` | Creates a Super Administrator, or promotes an existing account |

---

## Production deployment

Production runs with Docker Compose: PostgreSQL 17, the API, the website, Nginx with Let's Encrypt certificates, a Certbot renewal loop and a nightly database backup.

**Server:** Linux with Docker Engine and the Compose plugin, ports 80 and 443 open, and a DNS `A` record for your domain pointing at the server.

### 1. Configure

```bash
git clone <repository-url> rivala && cd rivala
```

```bash
cp .env.example .env
```

Edit `.env`: set `DOMAIN`, `PUBLIC_URL` (`https://` + domain), a long random `POSTGRES_PASSWORD` (`openssl rand -base64 32`) and `SMTP_URL` so password-reset emails are delivered. Without `SMTP_URL`, emails are only written to the API log.

### 2. Get the first TLS certificate

Nginx needs a certificate before it can start, so request the first one with Certbot's built-in web server (port 80 must be free). Replace the domain and email:

```bash
docker compose run --rm -p 80:80 --entrypoint certbot certbot certonly --standalone -d rivala.example.com --email you@example.com --agree-tos --no-eff-email
```

After this the `certbot` service renews certificates automatically, and Nginx reloads every 6 hours to pick them up.

### 3. Build and start

```bash
docker compose up -d --build
```

The API applies database migrations every time it starts. Load the platform defaults once, then create the Super Administrator:

```bash
docker compose exec api npm run db:bootstrap
```

```bash
docker compose exec api npm run admin:create
```

Open `https://<your-domain>` and sign in. Check that everything is running with `docker compose ps`; all services should be `Up`, and `api` and `web` should be `healthy`.

### Updating

```bash
git pull
```

```bash
docker compose up -d --build
```

New migrations are applied when the API container restarts. Take a backup first (below) if the release changes the database.

### Backups and restore

The `backup` service writes a compressed dump to `BACKUP_DIR` (default `./backups`) every night at `BACKUP_HOUR` (default 02:00, `TZ` time zone) and deletes dumps older than `BACKUP_RETENTION_DAYS` (default 14). Copy that folder off the server regularly, for example with a nightly `rsync` or object-storage sync.

Take a backup right now:

```bash
docker compose run --rm -e BACKUP_NOW=1 backup
```

Restore one. This replaces the current data, so stop the API and website first:

```bash
docker compose stop api web
```

```bash
docker compose run --rm --entrypoint pg_restore backup --clean --if-exists --no-owner -d rivala /backups/rivala-YYYYmmdd-HHMMSS.dump
```

```bash
docker compose start api web
```

### Logs

```bash
docker compose logs -f api web nginx
```

### Production notes

- Only Nginx is exposed to the internet. PostgreSQL, the API and the website are reachable only on the internal Docker network.
- Nginx overwrites `X-Forwarded-For` with the real client address, so the API's per-IP rate limits can't be bypassed by sending a fake header. Keep it that way if you put another proxy or a CDN in front: set it to pass the real client address instead.
- Session cookies are `HttpOnly; Secure; SameSite=Lax`, so the site must be served over HTTPS.
- Live updates use one API instance's memory. Running several API instances will need a shared pub/sub (e.g. Redis) first.

---

## Environment variables

**Compose (`.env` at the repository root):** see [`.env.example`](.env.example).

**API (`apps/api/.env`):**

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | — | PostgreSQL connection string |
| `WEB_ORIGIN` | `http://localhost:3000` | Website origin(s), comma separated: CORS, CSRF checks and links in emails |
| `PORT` / `HOST` | `4000` / `0.0.0.0` | Where the API listens |
| `SESSION_TTL_DAYS` | `30` | How long a sign-in lasts |
| `RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_MAX` | `300` / `10` | Requests per minute per IP, overall and on sign-in routes |
| `SMTP_URL`, `MAIL_FROM` | empty | Outgoing email; empty logs emails instead |
| `DEMO_PASSWORD` | random | Password for demo accounts |
| `LOG_LEVEL` | `info` | API log level |

**Website (`apps/web/.env.local`):**

| Variable | Default | Purpose |
|---|---|---|
| `API_INTERNAL_URL` | `http://localhost:4000` | Where the Next.js server reaches the API. Also the target of the `/api` rewrite, which is fixed when the site is built |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Canonical site URL for links and share previews |
