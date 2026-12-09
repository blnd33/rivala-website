# RIVALA — Phase 2 (Players, Teams & Rankings) Design

**Date:** 2026-12-09 · **Developed by:** CODA Agency · **Slogan:** Two Rivals. One Arena.
**Builds on:** `docs/superpowers/specs/2026-12-08-rivala-phase1-design.md` (architecture, schema, auth, RBAC, design system, i18n). This doc covers Phase 2 only and records the decisions Phase 3 (tournaments, live scoring, result approval) builds on.

---

## 1. Intent

Phase 1 gave RIVALA accounts, an admin panel and a homepage whose rankings come from demo data. Phase 2 makes the competitors real: a player picks their sports and answers each sport's questions, gets a public profile and a shareable player card, forms or joins teams, and climbs rankings that the platform computes itself, per sport, per season, globally, by country and by city.

**Success for Phase 2:**
- A new user can register, choose sports, upload a photo, set what is private, and see their profile.
- They can create a team or join one through an invitation or a request.
- An approved match result moves the ranking tables, the history graph and the homepage within seconds. Applying the same result twice changes nothing.
- An admin can open and close seasons, with carryover, and make an audited, reasoned adjustment to any ranking.
- `module.players`, `module.teams` and `module.rankings` can be switched on, and every link they reveal leads to a working page.

## 2. Goals / Non-goals / Anti-goals

**Goals (Phase 2)**
- Sport selection with the sport's own registration fields (TEXT / SELECT / NUMBER, required or optional), validated by the API against the sport's current definition.
- Photo uploads: player avatar and cover, team logo and cover. Validated, resized, metadata stripped.
- Player profiles: public page, privacy controls, per-sport ranking, history graph, record, statistics, teams, followers.
- Player card: a branded card on the profile and a share image (Open Graph) per sport.
- Teams for TEAM sports: create, edit, roster roles (captain, vice-captain, member), shirt number and position, invitations, join requests, leaving, removal, captaincy hand-over, transfers between teams with a cooldown.
- Ranking engine for every method the catalog uses: ELO, PERFORMANCE, SEASONAL, TOURNAMENT_POINTS (per-match part). It is idempotent, safe under concurrency, and can recompute a season from scratch.
- Ranking scopes: global, country and city, for players and teams.
- Seasons admin: create, activate, close and archive, with soft or hard carryover.
- Manual ranking adjustments with a required reason, written to RankingHistory and the audit log.
- Admin pages for players, teams, seasons and rankings.
- Public pages: players directory, player profile, teams directory, team page, rankings.

**Non-goals (later phases)**
- Phase 3: entering and approving match results, disputes, corrections, tournaments, brackets, live scoring, referees, and tournament placement bonuses (the engine exposes the hook; Phase 3 calls it when a tournament completes). Statistics from match events are also Phase 3; Phase 2 only displays `PlayerStatistic` rows that exist.
- Phase 4: venues, news and store pages, global search (the players and teams directories have their own filters), email/SMS delivery of notifications.
- CUSTOM ranking method: no sport uses it; the admin rule editor rejects it with "not available yet" (§14, call 6).
- Image cropping UI: the server centre-crops. A crop tool can come later without API changes.

**Anti-goals (would be failure even if it "works")**
- A ranking that changes without a RankingHistory row giving the reason.
- Private fields (date of birth, city when hidden, email, phone) present in a public API response, even when the UI does not show them.
- A player who is an active member of two teams in the same sport.
- An uploaded file served back with a type or content the server did not produce itself.
- Rankings that differ depending on whether results were applied one by one or recomputed.

## 3. Constraints

- Everything from Phase 1 still holds: envelope `{ data, meta? }` / `{ error }`, `requirePermission` guards, `writeAudit` in the same transaction, CSRF header on cookie-authenticated writes, no hardcoded sports, rules or numbers.
- No new tables where an existing one already fits. The schema was designed for these features; Phase 2 adds one table (`MediaAsset`) and a few columns and indexes (§7).
- `Season` is platform-wide, not per sport. One season is ACTIVE at a time; rankings are per (sport, season).
- Production runs on one server with Docker Compose. Uploads go to a Docker volume behind Nginx; an S3-compatible driver must be possible without changing callers.
- Dev and CI run without Docker (embedded Postgres), so image processing must be a normal npm dependency (`sharp`, prebuilt binaries).

## 4. Approaches considered

**Ranking updates**

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Incremental `applyResult(resultId)` inside the approval transaction, plus a deterministic `recomputeSeason(sportId, seasonId)` used for corrections and rule changes | Rankings change the moment a result is approved; two code paths that must agree, so tests compare them on the full demo data set |
| B | Always recompute the whole season on every result | One code path; cost grows with every match and every approval locks the whole table |
| C | Nightly batch job | Simple; players wait a day to see the result, which defeats the product |

**Upload storage**

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | `Storage` adapter with a local-disk driver (Docker volume, served by Nginx at `/media/`) | No new service; backups must include the volume. An S3 driver drops in later |
| B | S3-compatible object storage now | Scales across servers; needs an account and keys the project does not have yet |
| C | Store images in Postgres | One backup; bloats the database and every read goes through the API |

Chosen by Claude: **A** for both.

## 5. Player registration and sports

- Registration stays account-only (Phase 1 call 6). After registering, the user lands on `/onboarding/sports`.
- Onboarding lists enabled sports. Picking a sport shows its registration fields, rendered from `SportRegistrationField` in `sortOrder`. One sport is marked primary (first pick by default).
- The API validates answers with a zod schema it builds from the sport's fields at request time:
  - TEXT: trimmed, max 120 characters.
  - SELECT: must be one of `options`.
  - NUMBER: finite number.
  - required: must be present. Unknown keys are dropped.
- Answers are saved in `PlayerSport.details`. If an admin later adds a required field, existing players are not invalidated; their profile shows "complete your details", and the next save must include it.
- A player without any sport can browse but does not appear in the players directory, rankings or team searches. Onboarding can be skipped, and a banner on the account page brings them back.
- Removing a sport: allowed unless the player is an active team member in that sport (409 `IN_TEAM`). Ranking rows and history are kept, because past results stay true.

## 6. Uploads

- `POST` multipart, one file, max 5 MB (setting `uploads.maxBytes`).
- Type is checked from the file's bytes, not its name or header. Allowed: JPEG, PNG, WebP. Anything else returns 415 `UNSUPPORTED_MEDIA`.
- Processed with `sharp`:
  - auto-rotated, then every bit of metadata (EXIF, GPS) stripped;
  - centre-cropped and resized to the slot: avatar and logo 512×512, cover 1600×600;
  - re-encoded to WebP.
  The server only ever serves bytes it encoded itself.
- Stored under a random UUID name in `media/<kind>/<uuid>.webp`. A `MediaAsset` row records the owner, kind, size and dimensions. The URL is written to `UserProfile.avatarUrl` / `coverUrl` or `Team.logoUrl` / `coverUrl`. The replaced asset is deleted after the transaction commits.
- Nginx serves `/media/` from the volume with `Cache-Control: public, max-age=31536000, immutable` and `X-Content-Type-Options: nosniff`. File names never repeat, so long caching is safe.
- Rate limit: 20 uploads per user per hour.
- Moderation: admins with `players.write` / `teams.write` can remove any photo (audited).
- The nightly backup job also archives the media volume.

## 7. Data model changes (migration `phase2`)

| Change | Why |
|---|---|
| New `MediaAsset(id, ownerUserId, kind AVATAR/COVER/TEAM_LOGO/TEAM_COVER, path @unique, bytes, width, height, createdAt)` | Track and clean up uploaded files |
| `Ranking.position Int?` (was required) | Provisional subjects have no position (§9.4) |
| `Ranking.established Boolean @default(false)` | Once a subject has played `minMatches` in a sport, they stay established across seasons |
| `Ranking.scoreFor Int @default(0)`, `Ranking.scoreAgainst Int @default(0)` | Goal and set difference for SEASONAL tie-breaks |
| Partial unique index on `TeamMember(teamId, playerId) WHERE "leftAt" IS NULL` | A player is in a team at most once at a time |
| Partial unique index on `TeamInvitation(teamId, playerId) WHERE status = 'PENDING'` | No duplicate pending invites or requests |
| `TeamInvitation.expiresAt DateTime`, `TeamInvitation.createdById Uuid?` | Invitations expire (default 14 days); record who sent it |
| Partial unique index on `Season(status) WHERE status = 'ACTIVE'` | One active season, enforced by the database |

"One active team per sport per player" cannot be a plain index, because `TeamMember` has no sport column. The team service enforces it under a per-player advisory lock (`pg_advisory_xact_lock`) in the same transaction as the insert, and a test runs two accepts at once.

`docs/database.md` is updated with these changes.

## 8. Privacy

`UserProfile.privacy` becomes a validated shape (`profilePrivacySchema` in shared):

```ts
{ showAge: boolean /* default false */, showCity: boolean /* default true */, showFollowers: boolean /* default true */ }
```

The stored `{ dateOfBirth, city }` keys are migrated to `showAge`, `showCity`.

- The full date of birth is never public. With `showAge` on, the API returns `age` only.
- Email, phone and username-to-user-id mapping are never public.
- With `showCity` off, the player is also left out of the CITY scope listing *for the public*. Their CITY ranking row still exists, so turning the setting back on needs no recompute. COUNTRY and GLOBAL stay public.
- Privacy is applied in one serializer (`toPublicPlayer`) that every public route uses. Tests assert that hidden fields are absent from the JSON, not just empty.
- Users with `players.write` see the full record in admin routes only.

## 9. Ranking engine

### 9.1 Where it lives

`apps/api/src/modules/rankings/`:
- `methods/*.ts`: pure calculators, no database.
- `engine.ts`: persistence.
- `scopes.ts`: works out which scope rows a subject has.

`elo.ts` stays and gains draw support.

### 9.2 Inputs

`applyResult(tx, resultId, { actorId })` loads:
- the APPROVED `MatchResult`;
- its `Match` (kind, sport, season, `endedAt`);
- `MatchParticipant` rows;
- the sport's active `RankingRule`.

The season is `match.seasonId`, else the season whose dates contain `endedAt`, else the ACTIVE one. If the season is CLOSED or ARCHIVED, it returns 409 `SEASON_CLOSED`. FRIENDLY matches are skipped unless `countFriendlies`.

Subjects:
- INDIVIDUAL and DOUBLES sports: players. Doubles partners each have their own rating; the side's average sets the expectation.
- TEAM sports: teams.

### 9.3 Methods

| Method | Used by | Change per match |
|---|---|---|
| ELO | padel, table tennis, snooker, 9-ball | `k × (S − E)`, where S is 1, ½ or 0 (draws only if `scoringSchema.allowDraw`). `k = provisionalKFactor` until established. Snooker: the winner also takes `frameMarginBonus × min(margin − 1, 3)` from the loser, so the total stays zero-sum. |
| PERFORMANCE | 10-ball | Elo delta × `(1 + rackMarginWeight × (margin − 1))`, rounded. |
| SEASONAL | football 7v7 / 11v11, volleyball | Points table from parameters: football `win / draw / loss`; volleyball `win30` (3-0 or 3-1), `win32`, `loss23`, `loss03` (0-3 or 1-3). |
| TOURNAMENT_POINTS | e-sports | `perWin` / `perLoss`, floored at 0. Placement bonuses (`champion`, `runnerUp`, …) come from `applyPlacement(tournamentId)`, built and tested now and called by Phase 3. |

Parameters are validated per method by zod schemas in shared. The sports editor uses the same schemas, so a rule that would break the engine cannot be saved.

### 9.4 Standings

- Every subject has one rating per (sport, season). Scope rows hold the same points; only positions differ.
- Order by:
  - ELO, PERFORMANCE, TOURNAMENT_POINTS: points.
  - SEASONAL: points, then score difference, then score for, then wins.
  Ties left after that share a position (1, 2, 2, 4), as `rankStandings` already does.
- A subject is **provisional** until established (`minMatches` played in that sport in any season). Provisional rows have `position = null`, are listed in a separate "provisional" tab and are left out of homepage top lists.
- Positions are recomputed with one SQL window-function `UPDATE` per affected (sport, season, scope, scopeRef). `previousPosition` is set only on rows whose position actually changed, so movement arrows stay true for subjects who did not play.

### 9.5 Idempotency and concurrency

- `applyResult` first takes `pg_advisory_xact_lock(hash('ranking', sportId, seasonId))`, so applies within one sport and season run one at a time.
- It then inserts the RankingHistory rows. The existing unique keys `(matchId, playerId)` / `(matchId, teamId)` make a second apply of the same match a no-op that returns `{ applied: false }`.
- History reason for a match: `match:<matchId>`, shown on the web as "Match vs <opponent>".

### 9.6 Recompute

`recomputeSeason(sportId, seasonId, { actorId, reason })`:
- deletes that season's Ranking and match-driven RankingHistory rows;
- starts from carryover (§10);
- replays every APPROVED result in `(endedAt, approvedAt, id)` order and re-applies manual adjustments at their timestamps.

It is used when:
- an admin changes a rule's parameters and chooses "recompute this season" (the other choice is "apply from now on");
- Phase 3 corrects or supersedes a result.

It is audited. A test checks that applying results one at a time and recomputing give identical tables on the demo data.

### 9.7 Manual adjustments

`POST /admin/rankings/adjustments` [rankings.write] takes `{ sportId, seasonId, playerId | teamId, pointsDelta, reason }`. The reason is required, 10–500 characters.
- It writes a RankingHistory row with `matchId = null` and `actorId`, plus an audit log entry, re-ranks, and notifies the player (`ranking.adjusted`).
- Adjustments to CLOSED seasons are refused.

### 9.8 Live updates and notifications

After commit, the engine publishes `ranking:<sportSlug>` and `home` events, using the Phase 1 hub's public channels. Notifications:
- `ranking.top10`: entered the top 10 (GLOBAL).
- `ranking.first`: reached #1 (GLOBAL).
- `ranking.adjusted`: an admin adjusted the ranking.

There is no per-match ranking notification, to avoid noise.

## 10. Seasons

- Admin [seasons.write] creates seasons as DRAFT with name, dates and carryover (`{ reset: 'soft' | 'hard' | 'none', carryoverPercent: 0–100 }`).
- **Activate:** only if no other season is ACTIVE (index-enforced). For each sport using ELO, PERFORMANCE or TOURNAMENT_POINTS, rows from the last CLOSED season are carried over:
  - soft: `initial + (old − initial) × pct / 100`;
  - hard: `initial`;
  - none: `old`.
  Each carried row gets a RankingHistory row (reason `carryover:<fromSeasonId>`). `established` is carried; match counters start at 0. SEASONAL sports always start empty. Activation runs once per season: a second call returns 409 `SEASON_STATE`.
- **Close:** freezes rankings. The engine refuses changes (409 `SEASON_CLOSED`). Final positions stay as the season's standings.
- **Archive:** hides the season from public season pickers; data is kept.
- DRAFT seasons can be edited and deleted. Others can only be renamed.
- All transitions are audited and publish a `home` event.

## 11. Teams

- Teams exist for TEAM sports only (football 7v7, football 11v11, volleyball). Padel pairs are not teams; padel rankings follow each player (catalog description).
- **Create:** any signed-in player registered in that sport, who is not already an active member of a team in it. The creator becomes CAPTAIN. Slug is generated from the name and never changes. Name, city, description, logo and cover can be edited.
- **Who manages a team:** its CAPTAIN and VICE_CAPTAIN (membership role in *that* team), or anyone with `teams.write`.
  - The `team_captain` role is granted automatically to a user while they captain at least one team, so the admin users list stays accurate.
  - Captain-only actions: hand over captaincy, appoint or remove vice-captains, archive the team.
- **Roster limit:** `Sport.teamSize × teams.rosterFactor` (setting, default 2): 14 for 7v7, 22 for 11v11, 12 for volleyball.
- **Invitations and requests:**
  - A captain invites a player (INVITE), or a player asks to join (REQUEST). The other side accepts or rejects; the sender can cancel.
  - Invitations expire after `teams.invitationDays` (default 14).
  - Each event sends a notification: `team.invited`, `team.requested`, `team.accepted`, `team.rejected`, `team.removed`, `team.captaincy`.
- **Transfers:**
  - Accepting a place in another team of the same sport ends the old membership (`leftAt`) in the same transaction.
  - A player may change team in a sport at most once per `teams.transferCooldownDays` (default 14). Otherwise 409 `TRANSFER_COOLDOWN`.
  - Phase 3 adds: no transfers while either team is in a running tournament.
- **Leaving:** members can leave any time. The captain must hand over first, unless they are the last member, in which case the team is archived (`deletedAt`). Archived teams keep their history and rankings, and their pages show "archived".
- Membership history (`joinedAt` / `leftAt`) is public on the team page and the player profile.

## 12. API

All routes are under `/api/v1`. "Me" routes need a session; admin routes need the permission shown.

**Public**
- `GET /players?sport&city&country&q&page`: players with at least one sport.
- `GET /players/:rivalaId`: profile (privacy applied), sports, teams, follower count.
- `GET /players/:rivalaId/sports/:slug?season`: rankings in each scope, history series, record, stats, recent results.
- `GET /teams?sport&city&q&page`, `GET /teams/:slug`: roster, membership history, ranking.
- `GET /rankings?sport&season&scope&scopeRef&subject=player|team&provisional&page`
- `GET /seasons`: ACTIVE and CLOSED seasons.

**Me**
- `PATCH /me/profile`: fullName, bio, cityId, dateOfBirth, privacy.
- `POST|DELETE /me/avatar`, `POST|DELETE /me/cover`
- `GET /me/sports`, `PUT /me/sports/:sportId`, `DELETE /me/sports/:sportId`, `POST /me/sports/:sportId/primary`
- `POST|DELETE /players/:rivalaId/follow`
- `GET /me/team-invitations`
- `POST /teams`, `PATCH /teams/:id`, `POST|DELETE /teams/:id/logo|cover`, `DELETE /teams/:id` (archive)
- `POST /teams/:id/invitations`, `POST /teams/:id/requests`
- `POST /team-invitations/:id/accept|reject|cancel`
- `PATCH /teams/:id/members/:memberId` (role, position, number)
- `DELETE /teams/:id/members/:memberId`
- `POST /teams/:id/leave`, `POST /teams/:id/captain`

**Admin**
- `GET /admin/players`, `GET|PATCH /admin/players/:id`, `DELETE /admin/players/:id/avatar|cover` [players.write]
- `GET /admin/teams`, `PATCH /admin/teams/:id`, member add/remove, `DELETE /admin/teams/:id` [teams.write]
- `GET|POST /admin/seasons`, `PATCH|DELETE /admin/seasons/:id`, `POST /admin/seasons/:id/activate|close|archive` [seasons.write]
- `POST /admin/rankings/adjustments`, `POST /admin/rankings/recompute`, `GET /admin/rankings/history` [rankings.write]

New error codes: `UNSUPPORTED_MEDIA`, `FILE_TOO_LARGE`, `CAPTAIN_MUST_HAND_OVER`, `IN_TEAM`, `ALREADY_IN_TEAM`, `ROSTER_FULL`, `TRANSFER_COOLDOWN`, `NOT_CAPTAIN`, `INVITATION_STATE`, `SEASON_STATE`, `SEASON_CLOSED`, `SPORT_NOT_REGISTERED`, `METHOD_UNAVAILABLE`.

## 13. Web app

**Public pages** (each returns 404 while its flag is off, so a link is never dead):
- `/players`: directory with filters (sport, city, search), player cards in a grid.
- `/players/[rivalaId]`: header (cover, avatar, name, Rivala ID, city, sports). Sport tabs show:
  - the ranking in each scope with movement;
  - a points-over-time chart (Recharts, from RankingHistory);
  - record and streak;
  - statistics;
  - recent results;
  - teams.
  Also a follow button and the player card. It carries Open Graph tags.
- `/players/[rivalaId]/card/[sport]`: share image route (`next/og` `ImageResponse`, 1200×630). It uses the site's fonts, including an Arabic-script font, so Kurdish and Arabic names render.
- `/teams` and `/teams/[slug]`: roster with roles, numbers and positions; ranking; membership history; join-request button.
- `/rankings`: sport tabs, scope switch (global, country, city), season picker, players or teams, provisional tab, movement arrows. Live-updates over the `ranking:<sport>` channel.
- Homepage: "Top players" and "Top teams" link to `/rankings` and to profiles when the flags are on. Nav items switch from anchors to pages per flag (existing `navItems` behaviour).

**Account pages:** `/onboarding/sports`, `/account/profile` (details, photos, privacy), `/account/sports`, `/account/teams` (memberships, invitations and requests, create team), `/teams/[slug]/manage` (captains).

**Admin pages:** `/admin/players`, `/admin/teams`, `/admin/seasons`, `/admin/rankings` (history explorer, adjustment form with required reason, recompute with confirmation). Admin stays English-only (Phase 1 decision).

**Look:** Phase 1 design system. The player card uses the crimson and night palette with gold for #1 to #3; no new colours. Cards stay squared-off (anti-goal: very rounded cards).

## 14. Internationalization

- New public and account strings go into all four message files.
- Notification types get `notifications.types.<type>.title|body`.
- Player and team names are user content and are not translated.
- Registration field labels and options come from the admin and are shown as entered. The `Translation` table can hold per-locale labels later; that is Phase 4 "full translations".
- Numbers and dates use the locale's formatter. Digits stay Western (`latn`) in every locale, as `apps/web/src/lib/format.ts` already does.

## 15. Testing

- **Engine unit tests:** each method's calculator, draws, doubles, margin bonuses, tie-breakers, shared positions, provisional handling.
- **Engine integration tests:**
  - applying twice changes nothing;
  - two concurrent applies of different matches give the same result as running them in sequence;
  - incremental application equals `recomputeSeason` on the full demo data set;
  - closed season refuses changes;
  - adjustments are written to history and audit.
- **API tests per module:**
  - privacy fields absent from public JSON;
  - registration-field validation;
  - upload type sniffing (SVG renamed to `.jpg` is rejected) and EXIF removal;
  - team permissions table: member, vice-captain, captain, other team's captain, admin;
  - one-team-per-sport under concurrent accepts;
  - roster limit, transfer cooldown;
  - season state machine and carryover maths.
- **Web:** component tests for the field renderer, privacy toggles, ranking table movement and player card. A Playwright smoke run: register → onboarding → upload avatar → create team → invite → accept → rankings page, in English and Kurdish (RTL).

## 16. Calls made by Claude (please check)

The original RIVALA brief is not in the repository, so these choices are proposals based on the Phase 1 design and schema.

1. Rankings update incrementally the moment a result is approved, with full season recompute for corrections and rule changes (§4).
2. Uploads go to a Docker volume served by Nginx, re-encoded to WebP; S3 later via the same adapter.
3. Teams only for TEAM sports; padel stays player-ranked with no fixed pairs.
4. Any registered player can create a team. The `team_captain` role is granted and removed automatically, rather than needing an admin.
5. Provisional players (fewer than `minMatches`) have no position and are left out of homepage top lists until established; once established, a player stays established across seasons.
6. CUSTOM ranking method is refused for now; no sport uses it.
7. Defaults:
   - roster = team size × 2;
   - invitations expire after 14 days;
   - 14-day transfer cooldown;
   - uploads up to 5 MB;
   - soft carryover at 50%.
   All are admin settings.
8. Hiding your city also hides you from the public city ranking list; country and global stay public.
9. Tournament placement bonuses are calculated by the engine but only applied once tournaments exist (Phase 3).
10. Onboarding sport selection can be skipped; players with no sport are not listed anywhere public.
