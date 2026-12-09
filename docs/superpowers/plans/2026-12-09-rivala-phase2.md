# RIVALA Phase 2 (Players, Teams & Rankings) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real competitors on RIVALA:
- sport selection with each sport's registration fields;
- photo uploads;
- public player profiles with privacy, and player cards;
- teams with invitations, requests and transfers;
- a ranking engine (ELO, PERFORMANCE, SEASONAL, TOURNAMENT_POINTS) with global, country and city scopes and history;
- a seasons admin with carryover;
- admin tools for players, teams, seasons and rankings.

At the end, `module.players`, `module.teams` and `module.rankings` can be switched on.

**Architecture:** unchanged from Phase 1. New API modules live in `apps/api/src/modules/{players,teams,seasons,rankings,media}`. New pages go in `apps/web/src/app/(site)/{players,teams,rankings,onboarding}` and `apps/web/src/app/admin/{players,teams,seasons,rankings}`. Shared zod schemas go in `packages/shared/src/schemas/{players,teams,rankings,seasons}.ts`.

**Tech Stack additions:**
- `@fastify/multipart` (Fastify 5 line)
- `sharp` (prebuilt binaries; works in the `node:24` Docker base and with embedded-Postgres dev)
- `next/og` for share images (ships with Next 16)

Versions are pinned at Task 1.

**Spec:** `docs/superpowers/specs/2026-12-09-rivala-phase2-design.md`

## Global Constraints

- Everything in the Phase 1 plan's Global Constraints still applies:
  - envelope;
  - pagination meta;
  - CSRF header;
  - no hardcoded sports, rules or numbers;
  - four locales with RTL;
  - `writeAudit(tx, …)` in the same transaction as the change.
- Every ranking change writes a RankingHistory row with a non-empty `reason`. Match rows use `match:<matchId>`, carryover rows `carryover:<seasonId>`, and admin rows the admin's text.
- Public player data goes only through `toPublicPlayer()`; no route builds its own public player JSON.
- Uploaded images are always re-encoded by `sharp` to WebP. The original bytes are never written to disk or served.
- Team management checks the membership role in *that* team (`CAPTAIN` / `VICE_CAPTAIN`) or the `teams.write` permission, never only the global `team_captain` role.
- New settings (seeded by bootstrap, editable in admin settings):
  - `teams = { rosterFactor: 2, invitationDays: 14, transferCooldownDays: 14 }`
  - `uploads = { maxBytes: 5242880 }`
- New feature-gated pages call `notFound()` when their flag is off.

## Review Focus

1. Same approved result applied twice, or two applies racing → rankings change once; second call returns `{ applied: false }` (Task 4 test).
2. Apply every demo result one by one vs `recomputeSeason` → identical Ranking rows (points, positions, counters) (Task 4 test).
3. Player with `showAge: false`, `showCity: false` → `GET /players/:rivalaId` JSON has no `dateOfBirth`, `age`, `city`, `email` or `phone` keys at all (Task 7 test).
4. Two invitations from different teams of the same sport accepted at the same time → exactly one succeeds, the other gets 409 (`INVITATION_STATE`: the first accept closed the other offer) and the player holds one active place (Task 8 test).
5. Captain of team A calls any manage route on team B → 403 `NOT_CAPTAIN` (Task 8 table test).
6. SVG or HTML renamed to `.jpg` → 415 `UNSUPPORTED_MEDIA`; JPEG with GPS EXIF → stored WebP has no EXIF (Task 6 test).
7. Activating a season twice, or while another is ACTIVE → 409 `SEASON_STATE`; carryover runs exactly once (Task 5 test).
8. Kurdish (ckb) locale → rankings table, player profile and player card mirror correctly and names render in the share image (Task 15 browser check).

---

### Task 1: Dependencies, migration, shared schemas

**Files:**
- `apps/api/package.json` (`@fastify/multipart`, `sharp`)
- `apps/api/prisma/schema.prisma`
- `apps/api/prisma/migrations/<ts>_phase2/migration.sql`
- `packages/shared/src/schemas/{players,teams,rankings,seasons}.ts`
- `packages/shared/src/index.ts`
- `docs/database.md`

**Schema changes (spec §7):**
- `MediaAsset` + enum `MediaKind`.
- `Ranking`: `position Int?`, `established Boolean @default(false)`, `scoreFor Int @default(0)`, `scoreAgainst Int @default(0)`.
- `TeamInvitation`: `expiresAt DateTime`, `createdById Uuid?`.
- Raw SQL partial unique indexes:
  - `team_member_active_uq` on `TeamMember(teamId, playerId) WHERE "leftAt" IS NULL`;
  - `team_invitation_pending_uq` on `TeamInvitation(teamId, playerId) WHERE status = 'PENDING'`;
  - `season_single_active_uq` on `Season(status) WHERE status = 'ACTIVE'`.
- Data migration: `UserProfile.privacy` `{dateOfBirth, city}` → `{showAge, showCity, showFollowers: true}`.

**Shared — Produces:**
- `profilePrivacySchema`, `profileUpdateSchema` (fullName 2–80, bio ≤ 500, cityId, dateOfBirth, privacy).
- `buildRegistrationDetailsSchema(fields: { key; type: 'TEXT'|'SELECT'|'NUMBER'; options: string[]; required: boolean }[]) → z.ZodObject` (TEXT trimmed ≤ 120, SELECT in options, NUMBER finite, unknown keys stripped).
- `teamCreateSchema`, `teamUpdateSchema`, `teamMemberUpdateSchema` (role, position ≤ 40, number 0–99), `invitationCreateSchema` (playerId or rivalaId, message ≤ 280).
- `rankingParametersSchema: Record<RankingMethod, z.ZodType>`:
  - ELO `{initial, kFactor, provisionalKFactor?, doubles?, frameMarginBonus?}`
  - PERFORMANCE `{initial, kFactor, rackMarginWeight}`
  - SEASONAL `{win, draw, loss, tournamentBonus?} | {win30, win32, loss23, loss03}`
  - TOURNAMENT_POINTS `{initial, perWin, perLoss, champion?, runnerUp?, semiFinal?}`
  - CUSTOM → always fails with `METHOD_UNAVAILABLE`.
- `rankingAdjustmentSchema` (pointsDelta ≠ 0, |delta| ≤ 1000, reason 10–500).
- `seasonInputSchema` (name, slug, startsAt < endsAt, carryover `{reset: 'soft'|'hard'|'none', carryoverPercent 0–100}`).

**Steps:**
- [ ] Write shared schema tests in `apps/api/test/shared-schemas.test.ts` (the shared package has no test runner of its own): each catalog sport's `ranking.parameters` passes its method schema; CUSTOM fails; registration builder rejects a SELECT value not in options and a missing required field.
- [ ] Update schema, `npx prisma migrate dev --name phase2`, regenerate client. Existing 126 API tests still pass (home routes handle `position` null by filtering `position: { not: null }`).
- [ ] Wire `rankingParametersSchema` into the existing sports admin write path, so an invalid rule returns 400.
- [ ] Update `docs/database.md`.

### Task 2: Ranking method calculators (TDD, pure)

**Files:**
- `apps/api/src/modules/rankings/elo.ts` (add draw)
- `apps/api/src/modules/rankings/methods/{elo,performance,seasonal,tournament-points,index}.ts`
- `apps/api/src/modules/rankings/standings.ts`
- `apps/api/test/ranking-methods.test.ts`

**Produces:**
- `eloUpdate({ home, away, score: 1 | 0.5 | 0, k })`. `homeWon` is kept as a deprecated alias until the seed migrates in Task 9.
- `type MatchOutcome = { winnerSide: 'HOME'|'AWAY'|null; homeScore; awayScore; breakdown }`.
- `type SubjectState = { id; points; matches; established }`.
- `calculate(method, params, { home: SubjectState[], away: SubjectState[], outcome, minMatches, sport }) → { deltas: Map<id, number>, result: Map<id, 'W'|'D'|'L'>, scoreFor, scoreAgainst }`.
- `applyPlacement(params, placement: 'champion'|'runnerUp'|'semiFinal') → number` (Phase 3 caller).
- `orderStandings(method, rows) → rows with position` (provisional rows get `position: null`; SEASONAL tie-breaks: points, score diff, score for, wins; then shared positions).

**Tests (each `it` = behaviour):**
- equal ratings, home wins, k 32 → +16 / −16
- draw between equals → 0; draw against stronger opponent → positive
- provisional subject uses `provisionalKFactor`; established uses `kFactor`
- doubles: both partners move by the same delta, from the side average
- snooker margin 4 frames, bonus 2 → winner gets elo delta + 6, loser loses the same (sum 0)
- 10-ball margin 3, weight 0.15 → delta × 1.3, rounded
- football SEASONAL win / draw / loss → 3 / 1 / 0
- volleyball 3-0 and 3-1 → 3; 3-2 → 2 (loser 1); 0-3 and 1-3 → loser 0
- TOURNAMENT_POINTS loss at 10 points with perLoss −15 → 0 (floored)
- `orderStandings` SEASONAL: equal points, better score diff ranks higher; full tie shares position (1, 2, 2, 4)
- provisional rows are listed last with `position: null`

- [ ] Write tests, implement, `npm test -w @rivala/api`.

### Task 3: Scopes and position updates

**Files:** `apps/api/src/modules/rankings/{scopes.ts,positions.ts}`, `apps/api/test/ranking-positions.test.ts`.

**Produces:**
- `scopesFor(tx, subject: { playerId } | { teamId }) → { scope, scopeRef }[]`. Always GLOBAL. COUNTRY and CITY come from the player profile's city (or the team's city), with the country derived from the city.
- `refreshPositions(tx, { sportId, seasonId, scope, scopeRef, subject: 'player'|'team', method })`: one SQL `UPDATE … FROM (SELECT id, RANK() OVER (ORDER BY …) …)` over non-provisional rows. It sets `previousPosition = position` only where the position changes, and `position = null` for provisional rows.

**Tests:**
- positions match `orderStandings` for a seeded table of 12 rows with ties
- a row whose position does not change keeps its `previousPosition`
- a player moving city: next apply creates the new city row; the old city row stays (history), and the public city list filters by the current city (Task 7)

- [ ] Write tests, implement.

### Task 4: Ranking engine (TDD, persistence)

**Files:**
- `apps/api/src/modules/rankings/{engine.ts,events.ts}`
- `apps/api/test/ranking-engine.test.ts`
- `apps/api/test/helpers.ts` (add `createSport`, `createSeason`, `createMatchWithResult` factories)

**Produces:**
- `applyResult(tx, resultId, { actorId? }) → { applied: boolean; changes: { subjectId, pointsBefore, pointsAfter, positionBefore, positionAfter }[] }`:
  1. Resolves the season (spec §9.2).
  2. Takes the advisory lock.
  3. Skips FRIENDLY unless `countFriendlies`.
  4. Inserts history (the unique conflict → `{ applied: false }`).
  5. Upserts GLOBAL + scope rows with the same points and counters (matches, W/D/L, streak, scoreFor/Against, established).
  6. Refreshes positions and fills `positionAfter` on history.
- `recomputeSeason(tx, { sportId, seasonId, actorId, reason })`: deletes the season's rows for that sport except manual and carryover history, re-seeds carryover, replays APPROVED results ordered by `(endedAt, approvedAt, id)` and re-applies manual adjustments by `createdAt`. Audited (`ranking.recompute`).
- `adjustRanking(tx, { sportId, seasonId, subject, pointsDelta, reason, actorId })`. Audited (`ranking.adjust`).
- `events.ts`: queues `ranking:<sportSlug>` + `home` publishes and `ranking.top10` / `ranking.first` / `ranking.adjusted` notifications, sent after commit.

**Tests:**
- applies an ELO result: GLOBAL, COUNTRY and CITY rows created with equal points; history row reason `match:<id>`
- second apply → `{ applied: false }`, no row changes
- `Promise.all` of two applies on different matches → same final table as sequential
- FRIENDLY skipped unless rule `countFriendlies`
- match in CLOSED season → 409 `SEASON_CLOSED`
- subject reaches `minMatches` → `established` true, position assigned
- adjustment writes history (matchId null, actorId, reason) + audit row, re-ranks
- **incremental == recompute:** run the demo generator from Task 9 against the test DB with apply-per-result, snapshot Rankings, run `recomputeSeason` for every sport, compare. (Lands with Task 9; until then use a 40-match generated fixture.)
- entering the top 10 queues `ranking.top10` once; not repeated when moving 8 → 7

- [ ] Write tests, implement, all API tests green.

### Task 5: Seasons module (TDD)

**Files:** `apps/api/src/modules/seasons/{routes.ts,service.ts}`, `apps/api/test/seasons.test.ts`.

**Routes:**
- `GET /seasons` (public: ACTIVE and CLOSED, newest first)
- admin [seasons.write]: `GET|POST /admin/seasons`, `PATCH|DELETE /admin/seasons/:id`, `POST /admin/seasons/:id/activate|close|archive`

**Produces:** `activateSeason(tx, id, actorId)` performs carryover (spec §10) through engine helpers, so the history reason is `carryover:<fromId>`.

**Tests:**
- only DRAFT can be deleted or fully edited; others rename only → 409 `SEASON_STATE`
- activate while another is ACTIVE → 409 `SEASON_STATE`; activate twice → 409
- soft 50%: 1400 with initial 1200 → 1300; hard → 1200; none → 1400
- SEASONAL sports get no carried rows
- `established` carried, counters reset
- close → `applyResult` for that season returns 409 `SEASON_CLOSED`
- player gets 403 on every admin seasons route
- every transition writes audit

- [ ] Write tests, implement.

### Task 6: Media uploads (TDD)

**Files:**
- `apps/api/src/modules/media/{storage.ts,images.ts,routes.ts}`
- `apps/api/src/app.ts` (register multipart, limits from settings)
- `apps/api/test/media.test.ts`, `apps/api/test/fixtures/{gps.jpg,tiny.png,evil.svg}`
- `docker/nginx/templates/rivala.conf.template` (`location /media/`)
- `docker-compose.yml` (volume `media` shared by api and nginx)
- `docker/backup.sh` (tar the media volume)
- `.env.example` (`MEDIA_DIR`, `MEDIA_PUBLIC_URL`)

**Produces:**
- `interface Storage { put(path, bytes): Promise<void>; remove(path): Promise<void>; url(path): string }`, `LocalDiskStorage(dir, publicUrl)`.
- `processImage(bytes, slot: 'avatar'|'cover'|'logo') → { webp: Buffer, width, height }`: sniffs magic bytes (JPEG / PNG / WebP only), `rotate()`, `resize` with `fit: 'cover'`, `.webp({ quality: 82 })`, no `withMetadata`.
- `replaceImage(tx, { ownerUserId, kind, bytes, target })`: writes the new file, the MediaAsset row and the URL. Removes the old file after commit.
- Routes: `POST|DELETE /me/avatar`, `POST|DELETE /me/cover`. Team image routes are added in Task 8 using the same helper. Rate limit 20/hour/user.

**Tests:**
- PNG upload → 200, URL ends `.webp`, file exists, MediaAsset row exists
- re-upload removes the previous file
- `evil.svg` renamed `x.jpg` → 415 `UNSUPPORTED_MEDIA`
- file over `uploads.maxBytes` → 413 `FILE_TOO_LARGE`
- `gps.jpg` → stored file `sharp().metadata()` has no `exif`
- unauthenticated → 401; cookie POST without CSRF header → 403

- [ ] Write tests, implement, update Nginx/compose/backup; `docker compose config` validates.

### Task 7: Players and profiles (TDD)

**Files:**
- `apps/api/src/modules/players/{routes.ts,service.ts,serialize.ts}`
- `apps/api/src/modules/me/routes.ts` (profile + sports)
- `apps/api/test/players.test.ts`

**Produces:**
- `toPublicPlayer(player, profile, viewer?)`: applies privacy, returns `age` (not `dateOfBirth`) only when `showAge`, omits keys rather than nulling them.
- Me routes: `PATCH /me/profile`, `GET /me/sports`, `PUT /me/sports/:sportId` (validates with `buildRegistrationDetailsSchema` from the sport's current fields; first sport becomes primary), `DELETE /me/sports/:sportId` (409 `IN_TEAM` while an active team member), `POST /me/sports/:sportId/primary`.
- Public routes: `GET /players` (only players with ≥ 1 sport; filters sport, city, country, q on name or Rivala ID), `GET /players/:rivalaId`, `GET /players/:rivalaId/sports/:slug?season`.
- `POST|DELETE /players/:rivalaId/follow`: idempotent, cannot follow self → 400.
- Admin [players.write]: `GET /admin/players`, `GET|PATCH /admin/players/:id`, `DELETE /admin/players/:id/avatar|cover`. All audited.
- City-ranking listing: `GET /rankings?scope=CITY` excludes players with `showCity: false` and players whose current city ≠ scopeRef.

**Tests:**
- Review Focus 3 (keys absent)
- `showAge` true → `age` correct across a birthday boundary (fixed clock)
- required field missing → 400 with field key in `details`; SELECT value outside options → 400
- admin adds a required field later → existing details still readable; next PUT without it → 400
- player with no sports not in `/players`
- follow twice → one Follower row; unfollow twice → 200
- admin route table: player 403, `players.write` 200

- [ ] Write tests, implement.

### Task 8: Teams (TDD)

**Files:**
- `apps/api/src/modules/teams/{routes.ts,service.ts,guards.ts,invitations.ts}`
- `apps/api/test/teams.test.ts`
- notification types added in `apps/api/src/modules/notifications/service.ts`

**Produces:**
- `requireTeamRole(teamId, roles: ('CAPTAIN'|'VICE_CAPTAIN')[])` guard. `teams.write` bypasses it.
- `joinTeam(tx, { teamId, playerId })`: takes `pg_advisory_xact_lock(hashtext('player:'||playerId))` and checks:
  - the sport is registered (`SPORT_NOT_REGISTERED`);
  - the roster limit (`ROSTER_FULL`);
  - the transfer cooldown (`TRANSFER_COOLDOWN`).
  It ends any active membership in another team of the same sport (transfer), then inserts the member.
- `syncCaptainRole(tx, userId)`: grants or removes `team_captain` based on CAPTAIN memberships.
- Routes as spec §12, Me and Admin team sections. Team images use `replaceImage` from Task 6.
- Invitation expiry: reads treat `expiresAt < now` as expired; accepting one → 409 `INVITATION_STATE`.

**Tests:**
- create team in INDIVIDUAL sport → 400; without the sport registered → 409 `SPORT_NOT_REGISTERED`; creator is CAPTAIN and gains `team_captain` role
- permission table over every manage route × {member, vice-captain, captain, other team's captain, `teams.write` admin, anonymous}
- vice-captain cannot hand over captaincy or archive → 403
- Review Focus 4 (concurrent accepts)
- roster at limit → 409 `ROSTER_FULL`
- transfer within cooldown → 409 `TRANSFER_COOLDOWN`; after cooldown, old membership gets `leftAt`
- captain leaving with other members → 409 `CAPTAIN_MUST_HAND_OVER`; last member leaving archives the team
- hand over captaincy → roles swap, `team_captain` role moves
- duplicate pending invitation → 409 `INVITATION_STATE`
- each event creates the right notification type for the right user

- [ ] Write tests, implement.

### Task 9: Bootstrap settings and demo seed through the engine

**Files:**
- `apps/api/prisma/seed/{bootstrap.ts,demo.ts,demo-data.ts,purge-demo.ts}`
- `apps/api/test/demo-seed.test.ts`

**Changes:**
- Bootstrap seeds the `teams` and `uploads` settings.
- The demo seed creates:
  - one CLOSED season (last year) with a small set of results;
  - the ACTIVE season, activated through `activateSeason` so carryover is exercised.
- It writes Match + APPROVED MatchResult rows and calls `applyResult` for each, replacing the inline Elo/points replay. Ranking rows and history now come from the engine.
- Demo players get `PlayerSport.details` answers drawn from each sport's fields.
- Demo teams get CAPTAIN/VICE_CAPTAIN roles, numbers and positions, plus a few pending invitations and requests.
- Remove the deprecated `homeWon` alias from `eloUpdate`.
- `purge-demo` removes demo MediaAssets (none by default; demo photos stay remote URLs).

**Tests:** the Review Focus 2 incremental-vs-recompute check over the full demo seed (moved here from Task 4's fixture), and demo seed is idempotent (second run exits with the existing message).

- [ ] Implement, run `npm run db:seed:demo` on a fresh dev DB, verify homepage still renders top players and teams.

### Task 10: Web — onboarding, profile, sports, photos

**Files:**
- `apps/web/src/app/(site)/onboarding/sports/page.tsx`
- `apps/web/src/app/(site)/account/{profile,sports}/page.tsx`
- `apps/web/src/components/forms/{registration-fields.tsx,image-upload.tsx,privacy-toggles.tsx}`
- `apps/web/src/app/actions.ts`
- `apps/web/src/app/(auth)/register/*` (redirect to onboarding after register)
- `apps/web/test/{registration-fields,image-upload,privacy-toggles}.test.tsx`

**Behaviour:**
- The field renderer maps TEXT / SELECT / NUMBER to inputs and shows the API's field errors inline.
- Image upload previews locally, posts multipart with the CSRF header, shows progress and errors (size, type), and refreshes the header avatar.
- Account page shows a "complete your sports" banner while the player has no sport.

**Tests:**
- renderer marks required fields and blocks submit until they're filled
- SELECT shows exactly the sport's options
- upload rejects a 6 MB file client-side with the size message
- privacy toggles post the right shape

- [ ] Write tests, implement, browser-check at mobile and desktop widths, LTR and RTL.

### Task 11: Web — players directory, profile, player card

**Files:**
- `apps/web/src/app/(site)/players/{page.tsx,[rivalaId]/page.tsx,[rivalaId]/card/[sport]/route.tsx}`
- `apps/web/src/components/players/{player-card.tsx,rating-chart.tsx,ranking-badges.tsx,follow-button.tsx}`
- `apps/web/public/fonts/*` (Arabic-script font for `ImageResponse`, if not already bundled)
- `apps/web/test/player-card.test.tsx`

**Behaviour:**
- Pages check `module.players` and call `notFound()` when it is off.
- Profile uses `generateMetadata` with the card route as `og:image`.
- Rating chart: Recharts line over RankingHistory `pointsAfter`, with carryover and adjustment points marked differently from match points.
- Card shows the avatar, name, Rivala ID, sport, global position (gold for 1–3), points, record and city (if public).

**Tests:**
- card shows "Provisional" instead of a position for provisional players
- gold accent only for positions 1–3
- hidden city not rendered

- [ ] Write tests, implement, check the share image in en and ckb.

### Task 12: Web — teams pages and management

**Files:**
- `apps/web/src/app/(site)/teams/{page.tsx,[slug]/page.tsx,[slug]/manage/page.tsx,new/page.tsx}`
- `apps/web/src/app/(site)/account/teams/page.tsx`
- `apps/web/src/components/teams/{roster.tsx,invite-dialog.tsx,invitation-list.tsx}`
- `apps/web/test/roster.test.tsx`

**Behaviour:**
- Pages are gated by `module.teams`.
- Manage page actions match the viewer's role: vice-captain sees no hand-over or archive.
- The invite dialog searches players by name or Rivala ID among players registered in the sport.
- Every error code from Task 8 has a translated message.

**Tests:**
- roster sorts captain, vice-captain, then members by number
- manage actions hidden for members
- archived team shows the archived notice and no join button

- [ ] Write tests, implement, browser-check the full invite → accept flow with two accounts.

### Task 13: Web — rankings page and homepage links

**Files:**
- `apps/web/src/app/(site)/rankings/page.tsx`
- `apps/web/src/components/rankings/{rankings-table.tsx,scope-switch.tsx,season-picker.tsx}`
- `apps/web/src/lib/site.ts` (nav)
- homepage top players and teams sections
- `apps/web/test/rankings-table.test.tsx`

**Behaviour:**
- Search params `sport`, `season`, `scope`, `ref`, `subject`, `tab=provisional`.
- Subscribes to `ranking:<sport>` via `lib/live.ts` and refetches on event.
- Homepage rows link to profiles and team pages when the flags are on.

**Tests:**
- movement arrow uses `previousPosition` (reuse the rank-movement helper)
- provisional tab shows no positions
- scope switch preserves the sport and season params

- [ ] Write tests, implement.

### Task 14: Admin — players, teams, seasons, rankings

**Files:**
- `apps/web/src/app/admin/{players,teams,seasons,rankings}/**`
- admin nav (flag-gated, same rule as public nav)
- `apps/web/src/app/admin/sports/*` (rule editor uses `rankingParametersSchema`; on parameter change asks "apply from now on" vs "recompute this season")

**Behaviour:**
- Adjustment form requires the reason (10+ characters) and shows the resulting points before submitting.
- Recompute asks for confirmation naming the sport and season.
- The season page shows state buttons valid for the current state only.
- Admin stays English-only.

- [ ] Implement; browser-check each page as Super Admin and as a role without the permission (route hidden and API 403).

### Task 15: Translations, docs, final verification

**Files:**
- `apps/web/messages/{en,ar,ckb,kmr}.json`
- `README.md` (uploads volume, new settings, enabling the flags)
- `docs/database.md`
- this plan's checkboxes

**Steps:**
- [ ] All new public, account and notification keys in all four files. A message-parity test (existing `messages.test.ts`) passes.
- [ ] Root `test` script runs API and web suites; `npm test` and `npm run build` green.
- [ ] Docker stack: upload an avatar through Nginx, fetch it from `/media/…` with the immutable cache header.
- [ ] Turn on `module.players`, `module.teams` and `module.rankings` in admin. Walk every nav link at desktop and mobile, in en and ckb, dark and light: no dead links, no layout breaks.
- [ ] Review Focus 1–8 re-checked and noted in the final summary.
