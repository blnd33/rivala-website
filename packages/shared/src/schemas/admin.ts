import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type Pagination = z.infer<typeof paginationSchema>;

const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes');

export const SPORT_TYPES = ['INDIVIDUAL', 'DOUBLES', 'TEAM'] as const;
export const RANKING_METHODS = ['ELO', 'TOURNAMENT_POINTS', 'SEASONAL', 'PERFORMANCE', 'CUSTOM'] as const;

export const sportInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug,
  type: z.enum(SPORT_TYPES),
  teamSize: z.coerce.number().int().min(1).max(30),
  icon: z.string().trim().min(1).max(60),
  coverUrl: z.string().url().or(z.literal('')).optional(),
  description: z.string().trim().max(2000).optional(),
  rules: z.string().trim().max(20000).optional(),
  scoringSchema: z.record(z.string(), z.unknown()).default({}),
  sortOrder: z.coerce.number().int().default(0),
  enabled: z.boolean().default(true),
  ranking: z
    .object({
      method: z.enum(RANKING_METHODS),
      parameters: z.record(z.string(), z.unknown()).default({}),
      minMatches: z.coerce.number().int().min(0).default(5),
      countFriendlies: z.boolean().default(false),
    })
    .optional(),
  statDefinitions: z
    .array(
      z.object({
        key: z.string().trim().regex(/^[a-z][a-zA-Z0-9_]*$/),
        label: z.string().trim().min(1).max(60),
        unit: z.string().trim().max(20).optional(),
      }),
    )
    .optional(),
  registrationFields: z
    .array(
      z.object({
        key: z.string().trim().regex(/^[a-z][a-zA-Z0-9_]*$/),
        label: z.string().trim().min(1).max(60),
        type: z.enum(['TEXT', 'SELECT', 'NUMBER']),
        options: z.array(z.string()).default([]),
        required: z.boolean().default(false),
      }),
    )
    .optional(),
});
export type SportInput = z.infer<typeof sportInputSchema>;

export const countryInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Use a 2-letter ISO code'),
  enabled: z.boolean().default(true),
});

export const cityInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug,
  countryId: z.string().uuid(),
  enabled: z.boolean().default(true),
});

export const roleInputSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{2,40}$/, 'Use lowercase letters, numbers and underscores'),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).optional(),
  permissions: z.array(z.string()).default([]),
});

export const settingUpdateSchema = z.object({ value: z.unknown() });

export const userRolesSchema = z.object({ roles: z.array(z.string()).min(1, 'Keep at least one role') });

export const bulkIdsSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(200) });
