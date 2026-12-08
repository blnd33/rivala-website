# RIVALA — Phase 1 (Foundation) Design

**Date:** 2026-12-08 · **Developed by:** CODA Agency · **Slogan:** Two Rivals. One Arena.
**Source spec:** the full RIVALA brief (sections 1–33) supplied in chat. This doc covers Phase 1 only and records decisions that later phases build on.

---

## 1. Intent

RIVALA is a production sports ranking and tournament platform, launching in Kurdistan (Duhok, Zakho, Erbil, Sulaymaniyah, Halabja) and built to expand to Iraq and beyond. Native iOS/Android apps come later, so the backend must be a standalone, versioned API — the website is just its first client.

Phase 1 lays the foundation every later phase stands on: architecture, the complete database schema, the brand design system, authentication, roles/permissions, a homepage driven entirely by real database data, and the admin panel foundation.

**Success for Phase 1:** a person can run the project locally with one command sequence, browse a premium homepage whose every number and card comes from Postgres, register and sign in, and a Super Admin can manage users, roles, sports, locations, settings and feature flags — with every permission enforced by the API and every admin action written to the audit log.

## 2. Goals / Non-goals / Anti-goals

**Goals (Phase 1)**
- Monorepo with independent API and web apps, shared validation package.
- Full normalized Prisma schema for all entities in spec §27 (so later phases add logic, not tables), with migrations.
- Design system implementing the attached palette (§5), dark default + light mode.
- Auth: register, sign in by email or phone + password, sign out, session list/revoke, password reset; DB-backed sessions usable by web (cookie) and future mobile (bearer).
- Granular RBAC: 10 default roles, custom roles, permission matrix, suspend/restore — enforced server-side.
- Homepage: all 13 sections from spec §6, data from the API.
- Admin foundation: Dashboard, Users, Roles & Permissions, Sports, Countries, Cities, Settings, Feature Flags, Audit Logs.
- i18n scaffolding for en / ar / ckb (Sorani) / Badini with RTL.
- Seed data per spec §32, isolated from production.
- Secure initial-admin creation CLI. Docker, Nginx and env example files. README. Automated tests for auth and permissions.

**Non-goals (later phases)**
- Phase 2: sport-specific registration fields, profile pictures/uploads, player profile & team pages, player cards, ranking engine calculations, seasons admin.
- Phase 3: tournament management, brackets, live scoring over WebSocket, referees, match verification/disputes, achievements logic.
- Phase 4: venues/news/store pages, notifications delivery, global search, full translations, monetization.
- Phase 5: PWA, push, production deploy execution, load/security testing.
- Google/Apple sign-in and 2FA: schema and auth module leave room; not implemented in Phase 1.

**Anti-goals (would be failure even if it "works")**
- Any hardcoded statistic, ranking rule, admin credential or sport list.
- A button, link or form that does nothing.
- Permissions enforced only by hiding UI.
- A generic dashboard-template look, cartoon graphics, gradient overload, very rounded cards.

## 3. Constraints

- Dev machine (Windows 11) has Node 24 / npm 11, **no Docker, no PostgreSQL**. Local dev uses the `embedded-postgres` npm package (real PostgreSQL binaries, started by a script). Production uses Docker Compose with the official Postgres image.
- Stack fixed by the brief: Next.js, TypeScript, Tailwind, Framer Motion, Lucide, Recharts, PostgreSQL, Prisma, REST, WebSockets. Stable, mutually compatible versions pinned at plan time.
- Never expose secrets to the frontend; no production data in localStorage.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Monorepo: `apps/api` (Fastify REST + Prisma + WS) and `apps/web` (Next.js site + admin), `packages/shared` | Two processes to run/deploy; cleanest path to mobile apps and single place for authorization |
| B | Next.js only, API as route handlers | Fastest start; API coupled to web releases, WS needs a side server anyway |
| C | Same as A but NestJS | Heavier framework and boilerplate with no benefit at this team size |

Chosen by Claude (user handed over the "how"): **A**.

## 5. Brand & design system

Palette from the attached image replaces the brief's burgundy palette. Functional colors from the brief are kept.

| Token | Hex | Role |
|---|---|---|
| `rival-500` | `#EC2743` | Primary accent: CTAs, active nav, rank #1, "home" side of a matchup |
| `rival-700` | `#8D1123` | Primary hover/pressed, accent borders |
| `rival-900` | `#540C16` | Deep accent: hero gradient stop, tier backgrounds |
| `plum-800` | `#382633` | Borders, dividers, quiet panels |
| `steel-500` | `#294755` | Secondary accent / "away" side of a matchup, raised surface, chart secondary |
| `steel-800` | `#11323F` | Card background |
| `ink-950` | `#0A151B` | Page background |
| `text-primary` | `#F5F0EB` | Primary text |
| `text-secondary` | `#92A1AA` | Secondary text (brief's `#92929D` nudged toward the teal family for harmony; contrast ≥ 4.5:1 on `ink-950`) |
| `success` | `#22C55E` | Rank up, wins |
| `danger` | `#EF4444` | Rank down, losses, errors (kept distinct from brand red by use of arrows/labels) |
| `gold` | `#D4AF37` | Achievements, trophies |

**Brand idea:** "Two Rivals" = **red vs steel-teal**. Matchups, comparisons and score cards put one side in red, the other in teal. This gives RIVALA a recognizable visual signature without extra decoration.

- Semantic CSS variables (`--bg`, `--surface`, `--surface-raised`, `--border`, `--accent`, `--fg`, `--fg-muted`…) mapped to the palette; Tailwind theme reads the variables so light mode is a variable swap. Light mode: warm off-white `#F5F0EB` background, white cards, `ink-950` text, same red accent.
- Typography: condensed bold display face for headlines/numbers (sports scoreboard feel), clean sans for body, and an Arabic-script face for ar/ckb/Badini. All self-hosted via `next/font`.
- Shape: small radii (4–8px), thin borders, flat surfaces, subtle single-direction gradients only in hero/feature areas, minimal glass (nav bar only).
- Motion: Framer Motion for page transitions, count-up statistics, rank-movement arrows; respects `prefers-reduced-motion`.
- Components: Button, IconButton, Card, Badge, RankMovement, StatTile, Avatar, SportChip, MatchCard, PlayerRow, Table, Tabs, Dropdown, Modal/ConfirmDialog, Toast, Skeleton, EmptyState, ErrorState, Pagination, Input/Select/DatePicker fields.
- Photography: real sports photos, stored as URLs in the database (sport covers, hero banners), editable by admin. Dev seed uses freely licensed stock photos.

## 6. Architecture

```
rivala/
  apps/api        Fastify, /api/v1, Prisma client, modules/*, OpenAPI at /api/docs
  apps/web        Next.js App Router: (public) site, (auth) pages, admin/ panel
  packages/shared zod schemas, DTO types, permission keys, locale list
  prisma/         schema.prisma, migrations, seed/ (demo) + bootstrap (production-safe)
  docker/         Dockerfiles, docker-compose.yml, nginx.conf
  scripts/        dev-db (embedded Postgres), create-admin
```

- **API modules** (each: routes → service → Prisma): `auth`, `users`, `roles`, `sports`, `locations`, `settings`, `feature-flags`, `stats`, `home`, `audit`. Read-only modules for homepage content: `players`, `teams`, `matches`, `tournaments`, `venues`, `news` (list endpoints only in Phase 1; full CRUD in their phases).
- **Response format:** `{ data, meta? }` on success; `{ error: { code, message, details? } }` on failure; list endpoints paginate with `page`, `pageSize`, `meta.total`.
- **Validation:** zod schemas in `packages/shared`, used by API (request validation) and web (forms).
- **Same-origin:** Next.js rewrites `/api/*` to the API in dev; Nginx does the same in production. Cookies stay first-party.
- **WebSocket:** `/api/v1/ws` endpoint registered with auth handshake; used from Phase 3.
- **Docs:** OpenAPI generated from route schemas, served at `/api/docs`.

## 7. Data model

All entities from brief §27 are created in Phase 1. Cross-cutting rules: UUID primary keys, `createdAt`/`updatedAt` everywhere, `deletedAt` soft delete on user-facing content (users, teams, venues, tournaments, news, products, sports), foreign keys with explicit `onDelete`, indexes on every lookup/filter column, unique constraints for duplicate prevention (e.g. `TournamentParticipant(tournamentId, playerId/teamId)`, `MatchResult(matchId)` approved-once, `RankingHistory(matchId, playerId)`).

Notable modelling decisions:
- **Rivala ID:** `RVL-` + 6-digit zero-padded value from a Postgres sequence, assigned on player creation, unique and immutable.
- **Sports are data:** `Sport` has `type` (individual/doubles/team), `teamSize`, `scoringSchema` (JSON describing sets/games/goals/frames), plus `SportRule`, `SportStatDefinition` and `SportRegistrationField` (dynamic registration fields) rows. `RankingRule` per sport stores methodology (`ELO | TOURNAMENT_POINTS | SEASONAL | PERFORMANCE | CUSTOM`) and JSON parameters — no formula in code is shared blindly across sports.
- **Translations:** a `Translation(entity, entityId, field, locale, value)` table for admin-managed dynamic content; UI strings live in message files.
- **Settings & flags:** `PlatformSetting(key, value JSON)` and `FeatureFlag(key, enabled)`, cached in the API with invalidation on write.
- **Audit:** `AuditLog(actorId, action, entity, entityId, before JSON, after JSON, ip, createdAt)` — written inside the same transaction as the change.
- **Demo vs production:** every seeded demo row carries `isDemo = true` on its root entities, and the demo seed is a separate command that refuses to run when `NODE_ENV=production`. A purge command removes demo data.

A schema reference doc (`docs/database.md`) is generated alongside the Prisma schema.

## 8. Authentication & security

- **Sessions:** opaque random token; only its SHA-256 hash stored in `Session` with device info, IP, expiry. Web gets it as an `HttpOnly; Secure; SameSite=Lax` cookie; mobile clients send `Authorization: Bearer`. Users can list and revoke sessions.
- **Passwords:** Argon2id. Reset via single-use, hashed, 30-minute token sent by email.
- **Email/phone:** sign in with either + password. Email and SMS go through adapter interfaces; dev adapter logs to console, SMTP adapter configured by env. SMS provider plugged in later.
- **CSRF:** cookie-authenticated mutating requests must carry a matching `Origin` and a custom header; bearer requests are exempt.
- **Rate limiting:** per-IP and per-account limits on auth routes; global default limit.
- **Other:** helmet-style security headers, zod validation on every input, Prisma parameterized queries, output encoding in React, suspended accounts lose all sessions immediately.
- **Initial admin:** `npm run admin:create` interactive CLI (or env-provided one-time values in CI) creates the Super Administrator. No credentials in source or seed.

## 9. Roles & permissions

- Permission keys are `module.action` strings (e.g. `users.read`, `users.suspend`, `roles.manage`, `sports.write`, `settings.write`, `audit.read`) defined in `packages/shared` and synced into the `Permission` table on boot.
- Default roles seeded from the brief (Super Administrator … Visitor). Super Administrator implicitly has all permissions and cannot be deleted or demoted below one active holder.
- Every API route declares the permission it needs; a Fastify `preHandler` checks it. Organizer/venue-owner scoped permissions ("only their own tournaments") are modelled with resource ownership checks in services, introduced with those modules.
- The web hides what the user can't do (fetched from `/api/v1/auth/me` permissions) purely for UX.

## 10. Web app

**Public site:** desktop top nav (logo, nav items, search, notifications, profile/sign-in, language and theme switches); mobile bottom nav (Home, Rankings, Tournaments, Matches, Profile) plus a menu sheet for the rest.

**Modules not yet built in Phase 1 are hidden via feature flags**, not shown as dead links. Each module (`rankings`, `tournaments`, `matches`, `players`, `teams`, `venues`, `news`, `store`) has a flag; the nav, homepage "view all" links and card links render only when the module is enabled. Flags for unbuilt modules ship **off**; each phase turns its flags on when its pages exist. Homepage sections still show their content (from seed data) — only navigation to unbuilt detail pages is withheld.

**Homepage sections** (all API-driven, each with skeleton, empty and error states):
1. Hero — headline, copy, Join Rivala / Explore Rankings CTAs, admin-managed banner images
2. Select your sport — enabled sports from DB with icon + cover
3. Live matches — matches with status LIVE (red/teal score cards)
4. Top-ranked players — current season ranking snapshot, with movement arrows
5. Top-ranked teams
6. Upcoming tournaments
7. Featured player of the week — admin-chosen via settings
8. Recent match results
9. Featured venues — admin-chosen
10. Latest news
11. Platform statistics — players, teams, completed matches, active tournaments, sports, cities, counted live from DB (cached 60s)
12. Join Rivala CTA
13. Footer — links, socials and contact from settings

**Auth pages:** sign in, register (Phase 1 fields: full name, username, email, phone, password, date of birth, country, city, preferred language), forgot/reset password, account settings (profile basics, language, theme, sessions).

**Admin panel** at `/admin`, separate layout and nav, guarded by `admin.access`:
- Dashboard: KPI tiles, user growth chart, sports popularity, most active cities, pending counts (Recharts), date filter.
- Users: search, filters, pagination, role assignment, suspend/restore with confirm dialogs, bulk suspend, CSV export.
- Roles & Permissions: create/edit custom roles, permission matrix.
- Sports: CRUD, enable/disable, rules, stat definitions, registration fields, ranking rule config.
- Countries / Cities: CRUD.
- Settings: branding (logo, favicon, colors), homepage banners, featured player/venue/tournament, social links, contact, SEO, maintenance mode, languages; Feature Flags toggles.
- Audit Logs: filterable read-only log with before/after diff.
- Remaining admin nav items from §24 appear as their phases ship (flag-gated, same rule as public nav).

## 11. Internationalization

- `next-intl`, locales `en` (default), `ar`, `ckb` (Sorani), and Badini. Badini is written in Arabic script as commonly used in Duhok, so it renders RTL; locale code `kmr` (Northern Kurdish). `dir` set on `<html>` per locale; layout uses logical CSS properties so RTL mirrors correctly.
- All UI text in message files. Phase 1 ships complete English and draft ar/ckb/kmr translations of Phase 1 strings, marked for native-speaker review.

## 12. Testing

- **API:** Vitest + a dedicated test database (embedded Postgres). Test-first for auth (register, login, reset, session revoke, suspension), permission enforcement (every admin route rejects users without the permission), Rivala ID uniqueness, audit-log writing, homepage stats counting.
- **Web:** component tests for key UI pieces; manual browser verification at desktop and mobile widths, LTR and RTL, dark and light.

## 13. Deployment artifacts (written, not executed, in Phase 1)

`docker-compose.yml` (postgres, api, web, nginx), multi-stage Dockerfiles, `nginx.conf` (TLS via Certbot, `/api` → api, rest → web, WebSocket upgrade), nightly `pg_dump` backup service with retention, `.env.example` for each app, README with local install and production deployment steps.

## 14. Calls made by Claude (please check)

1. Architecture A (separate Fastify API) over Next.js-only or NestJS.
2. Attached palette mapped as in §5; secondary text lightened to `#92A1AA` for contrast.
3. Embedded PostgreSQL for local dev because Docker/Postgres aren't installed.
4. Admin panel lives in the same Next.js app under `/admin` with its own layout; separation is enforced by the API, not by a second app.
5. Unbuilt modules hidden behind feature flags rather than linked to empty pages.
6. Phase 1 registration collects account fields only; sport selection and dynamic sport fields arrive in Phase 2.
7. Badini written in Arabic script (RTL), locale code `kmr`; non-English translations are drafts for native review.
8. Seed photos are freely licensed stock URLs stored in the DB, replaceable from admin.
