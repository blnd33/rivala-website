import type { Tx } from '../../db';
import type { Rule } from './methods';
import type { ScopeKey } from './scopes';

/**
 * Whether a row is listed in its scope right now. Rows stay stored when a player moves city or
 * hides it, or when a team is archived, so history survives; they just get no position.
 * Kept in SQL so a whole table re-ranks in one statement.
 */
const LISTED = {
  player: {
    GLOBAL: 'TRUE',
    COUNTRY: `EXISTS (SELECT 1 FROM "Player" p JOIN "UserProfile" up ON up."userId" = p."userId"
      LEFT JOIN "City" c ON c.id = up."cityId"
      WHERE p.id = r."playerId" AND COALESCE(c."countryId", up."countryId")::text = r."scopeRef")`,
    CITY: `EXISTS (SELECT 1 FROM "Player" p JOIN "UserProfile" up ON up."userId" = p."userId"
      WHERE p.id = r."playerId" AND up."cityId"::text = r."scopeRef"
        AND COALESCE((up.privacy->>'showCity')::boolean, TRUE))`,
  },
  team: {
    GLOBAL: `EXISTS (SELECT 1 FROM "Team" t WHERE t.id = r."teamId" AND t."deletedAt" IS NULL)`,
    COUNTRY: `EXISTS (SELECT 1 FROM "Team" t LEFT JOIN "City" c ON c.id = t."cityId"
      WHERE t.id = r."teamId" AND t."deletedAt" IS NULL AND COALESCE(c."countryId", t."countryId")::text = r."scopeRef")`,
    CITY: `EXISTS (SELECT 1 FROM "Team" t WHERE t.id = r."teamId" AND t."deletedAt" IS NULL AND t."cityId"::text = r."scopeRef")`,
  },
} as const;

/** Same order as `orderStandings` in methods.ts. */
const ORDER = {
  default: 'points DESC',
  SEASONAL: 'points DESC, ("scoreFor" - "scoreAgainst") DESC, "scoreFor" DESC, wins DESC',
};

/**
 * Re-ranks one table (sport, season, scope, subject kind) in a single statement. Only rows whose
 * position changes are written, and those keep their old position as `previousPosition`, so
 * movement arrows stay true for everyone who did not play.
 */
export async function refreshPositions(
  tx: Tx,
  t: { sportId: string; seasonId: string; key: ScopeKey; subject: 'player' | 'team'; method: Rule['method'] },
): Promise<void> {
  const column = t.subject === 'player' ? '"playerId"' : '"teamId"';
  const order = t.method === 'SEASONAL' ? ORDER.SEASONAL : ORDER.default;
  await tx.$executeRawUnsafe(
    `WITH base AS (
       SELECT r.id, r.position, r.points, r.wins, r."scoreFor", r."scoreAgainst",
              (NOT r.provisional AND ${LISTED[t.subject][t.key.scope]}) AS ranked
       FROM "Ranking" r
       WHERE r."sportId" = $1::uuid AND r."seasonId" = $2::uuid AND r.scope = $3::"RankingScope"
         AND r."scopeRef" = $4 AND r.${column} IS NOT NULL
     ), ranked AS (
       SELECT id, position AS old,
              CASE WHEN ranked THEN RANK() OVER (PARTITION BY ranked ORDER BY ${order}) END AS pos
       FROM base
     )
     UPDATE "Ranking" r SET "previousPosition" = ranked.old, position = ranked.pos::int, "updatedAt" = now()
     FROM ranked WHERE r.id = ranked.id AND ranked.old IS DISTINCT FROM ranked.pos`,
    t.sportId,
    t.seasonId,
    t.key.scope,
    t.key.scopeRef,
  );
}

/** Re-ranks every table of a sport and season, e.g. after a recompute or a privacy change. */
export async function refreshAllPositions(tx: Tx, sportId: string, seasonId: string, method: Rule['method']) {
  const tables = await tx.$queryRawUnsafe<{ scope: ScopeKey['scope']; scopeRef: string; subject: 'player' | 'team' }[]>(
    `SELECT DISTINCT scope::text AS scope, "scopeRef", CASE WHEN "playerId" IS NOT NULL THEN 'player' ELSE 'team' END AS subject
     FROM "Ranking" WHERE "sportId" = $1::uuid AND "seasonId" = $2::uuid`,
    sportId,
    seasonId,
  );
  for (const row of tables) {
    await refreshPositions(tx, { sportId, seasonId, key: { scope: row.scope, scopeRef: row.scopeRef }, subject: row.subject, method });
  }
}
