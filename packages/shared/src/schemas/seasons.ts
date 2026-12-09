import { z } from 'zod';

export const seasonCarryoverSchema = z.object({
  reset: z.enum(['soft', 'hard', 'none']).default('soft'),
  carryoverPercent: z.number().min(0).max(100).default(50),
});
export type SeasonCarryover = z.infer<typeof seasonCarryoverSchema>;

export const seasonInputSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes'),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    carryover: seasonCarryoverSchema.default({ reset: 'soft', carryoverPercent: 50 }),
  })
  .refine((v) => v.startsAt < v.endsAt, { message: 'The season must end after it starts', path: ['endsAt'] });

export const seasonUpdateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
  carryover: seasonCarryoverSchema.optional(),
});
