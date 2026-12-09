import { z } from 'zod';

const num = z.number().finite();
const pos = z.number().finite().positive();

/** Parameters each ranking method understands. The sports editor and the engine both use these. */
export const rankingParametersSchemas = {
  ELO: z
    .object({
      initial: num.default(1200),
      kFactor: pos,
      provisionalKFactor: pos.optional(),
      doubles: z.enum(['team-average']).optional(),
      /** Snooker: extra points per frame of margin beyond the first, up to 3 frames. */
      frameMarginBonus: z.number().min(0).max(20).optional(),
    })
    .strict(),
  PERFORMANCE: z
    .object({
      initial: num.default(1200),
      kFactor: pos,
      provisionalKFactor: pos.optional(),
      /** Each rack of margin beyond the first multiplies the Elo change by (1 + weight). */
      rackMarginWeight: z.number().min(0).max(1),
    })
    .strict(),
  SEASONAL: z.union([
    z
      .object({
        win: num,
        draw: num,
        loss: num,
        tournamentBonus: z.object({ champion: num, runnerUp: num, semiFinal: num }).partial().optional(),
      })
      .strict(),
    z.object({ win30: num, win32: num, loss23: num, loss03: num }).strict(),
  ]),
  TOURNAMENT_POINTS: z
    .object({
      initial: num.default(1000),
      perWin: num,
      perLoss: num,
      champion: num.optional(),
      runnerUp: num.optional(),
      semiFinal: num.optional(),
    })
    .strict(),
  CUSTOM: z.never({ message: 'The custom ranking method is not available yet' }),
} as const;

export type RankingMethodKey = keyof typeof rankingParametersSchemas;
export type EloParams = z.infer<(typeof rankingParametersSchemas)['ELO']>;
export type PerformanceParams = z.infer<(typeof rankingParametersSchemas)['PERFORMANCE']>;
export type SeasonalParams = z.infer<(typeof rankingParametersSchemas)['SEASONAL']>;
export type TournamentPointsParams = z.infer<(typeof rankingParametersSchemas)['TOURNAMENT_POINTS']>;

export function parseRankingParameters(method: RankingMethodKey, value: unknown) {
  return rankingParametersSchemas[method].safeParse(value);
}

export const RANKING_SCOPES = ['GLOBAL', 'COUNTRY', 'CITY'] as const;

export const rankingQuerySchema = z.object({
  sport: z.string().trim().min(1),
  season: z.string().trim().optional(),
  scope: z.enum(RANKING_SCOPES).default('GLOBAL'),
  ref: z.string().trim().optional(),
  subject: z.enum(['player', 'team']).optional(),
  // Query strings carry text: only "true"/"1" mean yes ("false" must not coerce to true).
  provisional: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const rankingAdjustmentSchema = z
  .object({
    sportId: z.string().uuid(),
    seasonId: z.string().uuid(),
    playerId: z.string().uuid().optional(),
    teamId: z.string().uuid().optional(),
    pointsDelta: z.number().finite().refine((v) => v !== 0, 'Enter a change other than 0').refine((v) => Math.abs(v) <= 1000, 'At most 1000 points at a time'),
    reason: z.string().trim().min(10, 'Give a reason of at least 10 characters').max(500),
  })
  .refine((v) => Boolean(v.playerId) !== Boolean(v.teamId), { message: 'Choose a player or a team' });

export const rankingRecomputeSchema = z.object({
  sportId: z.string().uuid(),
  seasonId: z.string().uuid(),
  reason: z.string().trim().min(10).max(500),
});
