import { z } from 'zod';

export const TEAM_ROLES = ['CAPTAIN', 'VICE_CAPTAIN', 'MEMBER'] as const;

export const teamCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  sportId: z.string().uuid(),
  cityId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
});

export const teamUpdateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  cityId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
});

export const teamMemberUpdateSchema = z.object({
  /** CAPTAIN is only reached by handing over captaincy. */
  role: z.enum(['VICE_CAPTAIN', 'MEMBER']).optional(),
  position: z.string().trim().max(40).nullable().optional(),
  number: z.number().int().min(0).max(99).nullable().optional(),
});

export const invitationCreateSchema = z.object({
  rivalaId: z.string().trim().regex(/^RVL-\d{6,}$/, 'Use a Rivala ID like RVL-000123'),
  message: z.string().trim().max(280).optional(),
});

export const joinRequestSchema = z.object({
  message: z.string().trim().max(280).optional(),
});

export const captainHandoverSchema = z.object({ memberId: z.string().uuid() });

export const teamListQuerySchema = z.object({
  sport: z.string().trim().optional(),
  city: z.string().trim().optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});
