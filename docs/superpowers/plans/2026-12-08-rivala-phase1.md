# RIVALA Phase 1 (Foundation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Working foundation of RIVALA: standalone REST API with auth + RBAC + admin modules, full Postgres schema, seeded demo data, and a Next.js site (DB-driven homepage, auth pages, admin panel) in the attached palette.

**Architecture:** npm-workspaces monorepo. `apps/api` (Fastify 5, Prisma 7 + `@prisma/adapter-pg`, zod type provider) serves `/api/v1`. `apps/web` (Next.js 16 App Router) renders the public site and `/admin`, calling the API server-side and via same-origin rewrites. `packages/shared` holds zod schemas, permission keys and locales.

**Tech Stack:** Node 24, TypeScript 5.9.3, Fastify 5.12, Prisma 7.10.1, PostgreSQL 17 (embedded-postgres 17.12.0-beta.19 for dev, `postgres:17` in Docker), zod 4.6, @node-rs/argon2 2.2, Vitest 4.1, Next 16.5, React 19, Tailwind 4.3, motion 15, lucide-react, recharts 3, next-intl 4.17, next-themes.

**Spec:** `docs/superpowers/specs/2026-12-08-rivala-phase1-design.md`

## Global Constraints

- All npm cache/temp on E: (`.npmrc` `cache=E:/npm-cache`; scripts set `TEMP/TMP` to `E:\rivala\.tmp`). Drive C: is full.
- Palette tokens exactly as spec §5: `#EC2743 #8D1123 #540C16 #382633 #294755 #11323F #0A151B`, text `#F5F0EB` / `#92A1AA`, success `#22C55E`, danger `#EF4444`, gold `#D4AF37`.
- Response envelope: success `{ data, meta? }`; error `{ error: { code, message, details? } }`. List meta: `{ page, pageSize, total }`; `pageSize` max 100, default 20.
- Rivala ID format `RVL-` + 6-digit zero-padded sequence value.
- Session cookie name `rivala_session`, `HttpOnly; SameSite=Lax; Path=/; Secure` in production, 30-day expiry.
- Mutating cookie-auth requests require header `x-rivala-csrf: 1` and an allowed `Origin`.
- No hardcoded stats, credentials or sport lists in code; Super Admin created only via `npm run admin:create`.
- Locales: `en` (default, LTR), `ar`, `ckb`, `kmr` (all RTL).
- Modules gated by feature flags: `module.rankings|tournaments|matches|players|teams|venues|news|store` (all ship `false` in Phase 1).

## Review Focus

1. Suspended user with a still-valid session cookie → next API call returns 401 `ACCOUNT_SUSPENDED` and sessions are deleted (Task 4 test).
2. Removing/suspending the last active Super Administrator → 409 `LAST_SUPER_ADMIN` (Task 5 test).
3. Register with `Blnd@Mail.com` when `blnd@mail.com` exists, or username differing only by case → 409 `EMAIL_TAKEN` / `USERNAME_TAKEN` (Task 4 test).
4. Fresh database with only bootstrap (no demo seed) → `GET /api/v1/home` returns empty arrays and zero stats, homepage renders empty states (Task 7 test + Task 10 check).
5. Arabic/Kurdish locales → `<html dir="rtl">`, nav and cards mirror, numbers stay legible (Task 9/13 browser check).

---

### Task 1: Monorepo scaffold, shared package, dev database

**Files:** `package.json` (workspaces `apps/*`, `packages/*`), `.npmrc`, `.gitignore`, `tsconfig.base.json`, `packages/shared/{package.json,src/index.ts,src/permissions.ts,src/locales.ts,src/schemas/*.ts}`, `scripts/dev-db.mjs`, `.env.example`.

**Interfaces — Produces:**
- `PERMISSIONS: readonly { key: string; module: string; description: string }[]`, `type PermissionKey`, `DEFAULT_ROLES: { key: string; name: string; permissions: PermissionKey[] | '*' }[]` (10 roles from brief §23; `super_admin` = `'*'`).
- `LOCALES = ['en','ar','ckb','kmr'] as const`, `RTL_LOCALES`, `DEFAULT_LOCALE='en'`.
- zod: `registerSchema`, `loginSchema` (`identifier` = email or phone, `password`), `forgotPasswordSchema`, `resetPasswordSchema`, `paginationSchema`, `sportInputSchema`, `cityInputSchema`, `countryInputSchema`, `roleInputSchema`, `settingUpdateSchema`.
- `scripts/dev-db.mjs`: starts embedded Postgres on port 5433, data dir `E:/rivala/.pgdata`, creates DBs `rivala` and `rivala_test`, stays running.

- [ ] Write files; `npm install`; run `node scripts/dev-db.mjs` → logs "Postgres ready on 5433".

### Task 2: Prisma schema + migration + DB docs

**Files:** `apps/api/prisma/schema.prisma`, `apps/api/prisma.config.ts`, `apps/api/prisma/migrations/*`, `docs/database.md`.

All §27 entities with spec §7 rules. Key models and constraints the API relies on:
- `User(id, email @unique (stored lowercase), phone @unique?, username @unique (lowercase), passwordHash, status ACTIVE|SUSPENDED, locale, theme, deletedAt?)`, `UserProfile(userId @unique, fullName, dateOfBirth, countryId, cityId, avatarUrl?, coverUrl?, bio?, isDemo)`.
- `Role(key @unique, name, isSystem)`, `Permission(key @unique, module)`, `RolePermission(@@id[roleId,permissionId])`, `UserRole(@@id[userId,roleId])`.
- `Session(tokenHash @unique, userId, userAgent, ip, expiresAt, lastUsedAt)`, `PasswordResetToken(tokenHash @unique, userId, expiresAt, usedAt?)`.
- `Player(userId @unique?, rivalaId @unique default dbgenerated rivala_id())` with SQL function `rivala_id()` using sequence `rivala_id_seq` in migration.
- Sports domain, teams, venues, seasons, tournaments (stages/groups/brackets/participants with `@@unique`), matches (participants/events/results/disputes), rankings (`Ranking @@unique[sportId,seasonId,scope,scopeRef,playerId|teamId]`, `RankingHistory @@unique[matchId,playerId]`), achievements, awards, news, store, notifications, sponsors, followers, `PlatformSetting(key @id, value Json)`, `FeatureFlag(key @id, enabled)`, `Translation @@unique[entity,entityId,field,locale]`, `AuditLog`.
- Root demo-capable entities carry `isDemo Boolean @default(false)`.

- [ ] `npx prisma migrate dev --name init` succeeds; `npx prisma generate` emits client to `apps/api/src/generated/prisma`.
- [ ] Write `docs/database.md` (entity groups, relations, constraints).

### Task 3: API core

**Files:** `apps/api/src/{app.ts,server.ts,config.ts,db.ts,lib/errors.ts,lib/pagination.ts,lib/http.ts,plugins/security.ts,plugins/auth.ts}`, `apps/api/test/helpers.ts`, `apps/api/vitest.config.ts`.

**Produces:**
- `buildApp(opts?: { logger?: boolean }): Promise<FastifyInstance>` — registers helmet, cors (web origin), cookie, rate-limit (global 300/min), zod type provider, swagger at `/api/docs`, websocket `/api/v1/ws`, error handler mapping `AppError`/zod/Prisma P2002 to envelope.
- `class AppError(status: number, code: string, message: string, details?)`.
- `ok(data, meta?)`, `paged(items, total, {page,pageSize})`.
- `app.authenticate` preHandler sets `req.user: { id, permissions: Set<string>, roles: string[] } | null`; `requirePermission(key: PermissionKey)` preHandler → 401 `UNAUTHENTICATED` / 403 `FORBIDDEN`.
- Test helpers: `createTestApp()`, `resetDb()` (truncate all tables in `rivala_test`), `createUser({ roles?: string[] })`, `login(app, identifier, password) → cookie string`.

- [ ] Test `GET /api/v1/health` → `{ data: { status: 'ok' } }`; unknown route → 404 envelope `NOT_FOUND`.

### Task 4: Auth module (TDD)

**Files:** `apps/api/src/modules/auth/{routes.ts,service.ts,sessions.ts,passwords.ts}`, `apps/api/src/adapters/{mailer.ts,sms.ts}`, `apps/api/test/auth.test.ts`.

Routes: `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` (user, profile, roles, permissions, rivalaId), `GET /auth/sessions`, `DELETE /auth/sessions/:id`, `POST /auth/password/forgot`, `POST /auth/password/reset`. Auth routes rate-limited 10/min/IP. Register creates User + UserProfile + Player (Rivala ID) + role `player` in one transaction, and logs in.

Tests (each `it` name = behavior):
- registers and returns rivalaId matching `/^RVL-\d{6}$/`, sets `rivala_session` cookie
- second registration gets next sequential Rivala ID
- rejects duplicate email case-insensitively → 409 `EMAIL_TAKEN`; duplicate username → 409 `USERNAME_TAKEN`; duplicate phone → 409 `PHONE_TAKEN`
- logs in by email and by phone; wrong password → 401 `INVALID_CREDENTIALS` (same message for unknown user)
- `/auth/me` without session → 401
- suspended user's existing session → 401 `ACCOUNT_SUSPENDED`
- logout deletes session; revoked session cannot call `/auth/me`
- forgot-password always 200; reset with valid token changes password and deletes all sessions; reused/expired token → 400 `INVALID_TOKEN`
- cookie-auth POST without `x-rivala-csrf` → 403 `CSRF`; bearer-auth POST without it → allowed

### Task 5: Users, roles, audit (TDD)

**Files:** `apps/api/src/modules/{users,roles,audit}/{routes.ts,service.ts}`, `apps/api/src/lib/audit.ts`, `apps/api/test/{users,roles,audit}.test.ts`.

**Produces:** `writeAudit(tx, { actorId, action, entity, entityId, before?, after?, ip? })`.

Routes (all under `/admin`, permission in brackets): `GET /admin/users` [users.read] (q, status, role, page), `GET /admin/users/:id` [users.read], `PATCH /admin/users/:id/roles` [users.manage_roles], `POST /admin/users/:id/suspend` & `/restore` [users.suspend], `POST /admin/users/bulk-suspend` [users.suspend], `GET /admin/users/export.csv` [users.export]; `GET/POST /admin/roles`, `PATCH/DELETE /admin/roles/:id` [roles.manage], `GET /admin/permissions` [roles.manage]; `GET /admin/audit-logs` [audit.read] (actor, entity, action, from, to, page).

Tests: player gets 403 on every admin route (table-driven over route list); admin with permission succeeds; suspend deletes target sessions and writes an AuditLog row with before/after status; cannot suspend or remove role from last active super_admin → 409 `LAST_SUPER_ADMIN`; system roles cannot be deleted → 409 `SYSTEM_ROLE`; custom role with permissions grants access on next request; CSV export contains header `rivalaId,username,email,status,roles,createdAt`.

### Task 6: Sports, locations, settings, feature flags (TDD)

**Files:** `apps/api/src/modules/{sports,locations,settings}/{routes.ts,service.ts}`, `apps/api/test/{sports,locations,settings}.test.ts`.

Public: `GET /sports` (enabled only), `GET /sports/:slug`, `GET /countries`, `GET /cities?countryId=`, `GET /settings/public` (branding, socials, contact, seo, featured ids, enabled locales, maintenance, flags map).
Admin: sports CRUD + `PATCH /admin/sports/:id/status` [sports.write] incl. nested rules/stat definitions/registration fields/ranking rule; countries/cities CRUD [locations.write]; `GET/PUT /admin/settings/:key` [settings.write]; `GET /admin/feature-flags`, `PATCH /admin/feature-flags/:key` [settings.write]. All writes audited. Settings/flags cached in-process, invalidated on write.

Tests: disabled sport hidden from public list but visible in admin list; slug uniqueness → 409; deleting a city in use → 409 `IN_USE`; flag toggle reflected in `/settings/public` immediately.

### Task 7: Home + stats + content reads (TDD)

**Files:** `apps/api/src/modules/{home,stats,admin-dashboard}/…`, `apps/api/test/home.test.ts`.

`GET /home` returns `{ banners, sports, liveMatches, topPlayers, topTeams, upcomingTournaments, featuredPlayer, recentResults, featuredVenues, latestNews, stats }`; `stats = { players, teams, completedMatches, activeTournaments, sports, cities }` counted from DB (cities = distinct cities with ≥1 player/team/venue), cached 60s. `GET /admin/dashboard?from&to` [admin.access]: totals, new registrations, growth series by day, popular sports, active cities, pending match approvals, pending tournament registrations.

Tests: empty DB → all arrays empty and stats zeros; after inserting 2 players, 1 completed + 1 scheduled match → `players=2, completedMatches=1`; soft-deleted/demo-purged rows not counted.

### Task 8: Bootstrap, demo seed, admin CLI

**Files:** `apps/api/prisma/seed/{bootstrap.ts,demo.ts,demo-data.ts,purge-demo.ts}`, `scripts/create-admin.ts`.

- `npm run db:bootstrap` (idempotent, prod-safe): permissions sync, 10 default roles, feature flags, default settings, Iraq + 5 cities, 9 sports with rules/stat definitions/ranking rules (Elo for padel/table tennis/snooker/9-ball/10-ball/e-sports; seasonal points for football 7v7/11v11/volleyball; parameters in JSON).
- `npm run db:seed:demo` refuses when `NODE_ENV=production`: 50 players, 10 teams, 5 venues, 1 active season, 5 tournaments, scheduled/live/completed matches, rankings + history, achievements, 6 news articles; all `isDemo=true`; demo user password from env `DEMO_PASSWORD` (default generated and printed).
- `npm run admin:create`: prompts email/username/password (or `ADMIN_EMAIL`/`ADMIN_PASSWORD` env), enforces password ≥ 12 chars, assigns `super_admin`.

- [ ] Run all three against dev DB; `GET /api/v1/home` returns populated data.

### Task 9: Web foundation & design system

**Files:** `apps/web/{next.config.ts,postcss.config.mjs,src/app/globals.css,src/i18n/*,messages/{en,ar,ckb,kmr}.json,src/lib/api.ts,src/components/ui/*,src/components/layout/*}`.

- `globals.css`: Tailwind 4 `@theme` mapping semantic vars to palette; `[data-theme=light]` overrides.
- `api.ts`: `apiGet<T>(path, { cookie? })` server-side using `API_INTERNAL_URL`; `apiSend<T>(method, path, body)` client-side same-origin with `x-rivala-csrf: 1`; both throw `ApiError(code, message, status)`.
- next-intl with locale cookie `rivala_locale` (no URL prefix); `<html lang dir>` from locale.
- UI kit per spec §5 component list; layout: `SiteHeader` (desktop nav, flag-gated), `MobileTabBar`, `MobileMenu`, `SiteFooter`, `LanguageSwitcher`, `ThemeToggle`.
- [ ] `npm run build -w apps/web` passes typecheck.

### Task 10: Homepage

**Files:** `apps/web/src/app/(site)/page.tsx`, `apps/web/src/components/home/*`.

13 sections per spec §10 from `GET /home`; hero copy exactly: "YOUR GAME. YOUR RANK. YOUR LEGACY." / "Compete with the best, climb the rankings and become part of the next generation of competitive sports." / buttons "Join Rivala" (→ /register) and "Explore Rankings" (rendered only if `module.rankings`, else "Sign in"). Stats count-up animate on view. Each section: skeleton (`loading.tsx` / Suspense), empty state, error boundary.
- [ ] Browser check desktop + 390px mobile, dark + light, en + ar.

### Task 11: Auth & account pages

**Files:** `apps/web/src/app/(auth)/{login,register,forgot-password,reset-password}/page.tsx`, `apps/web/src/app/(site)/account/page.tsx`, `apps/web/src/components/forms/*`.

Forms validate with shared zod schemas, show field errors from API `details`, loading and success states. Account page: profile basics, language, theme, active sessions with revoke.
- [ ] Browser check: register → lands on homepage signed in with Rivala ID in profile menu; logout; login by phone; forgot/reset via dev-console link.

### Task 12: Admin panel

**Files:** `apps/web/src/app/admin/{layout.tsx,page.tsx,users,roles,sports,countries,cities,settings,feature-flags,audit-logs}/…`, `apps/web/src/components/admin/*` (DataTable with search/filters/pagination/bulk select, ConfirmDialog, FormDrawer, Charts).

Layout guard: server fetch `/auth/me`; no `admin.access` → redirect to `/login?next=/admin`. Sidebar shows only items the user has permission for. Every mutation shows confirm dialog (destructive), toast on success/error, and revalidates.
- [ ] Browser check as super admin: suspend + restore a user, create custom role with `users.read`, toggle a sport, edit homepage banner, toggle a feature flag and see nav update, view audit entries for each.

### Task 13: Docker, docs, final verification

**Files:** `docker/{api.Dockerfile,web.Dockerfile,nginx.conf,backup.sh}`, `docker-compose.yml`, `apps/*/.env.example`, `README.md`.

- [ ] `npm test -w apps/api` all pass; `npm run build` passes for both apps.
- [ ] Review Focus 4 & 5 checked in browser.
