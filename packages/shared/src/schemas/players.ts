import { z } from 'zod';

/** Which personal fields other people can see. Date of birth itself is never public. */
export const profilePrivacySchema = z.object({
  showAge: z.boolean().default(false),
  showCity: z.boolean().default(true),
  showFollowers: z.boolean().default(true),
});
export type ProfilePrivacy = z.infer<typeof profilePrivacySchema>;

/** Reads a stored privacy value, filling defaults for anything missing or malformed. */
export function readPrivacy(value: unknown): ProfilePrivacy {
  const parsed = profilePrivacySchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : profilePrivacySchema.parse({});
}

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  headline: z.string().trim().max(80).nullable().optional(),
  cityId: z.string().uuid().nullable().optional(),
  dateOfBirth: z.iso.date().nullable().optional(),
  privacy: profilePrivacySchema.partial().optional(),
});
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

export type RegistrationFieldDef = {
  key: string;
  label: string;
  type: 'TEXT' | 'SELECT' | 'NUMBER';
  options: string[];
  required: boolean;
};

/**
 * Builds the validator for a sport's registration answers from the sport's current fields.
 * Unknown keys are dropped; empty optional answers are left out.
 */
export function buildRegistrationDetailsSchema(fields: RegistrationFieldDef[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const f of fields) {
    let base: z.ZodType;
    if (f.type === 'SELECT') {
      base = z.string().refine((v) => f.options.includes(v), { message: `Choose one of the options for "${f.label}"` });
    } else if (f.type === 'NUMBER') {
      base = z.coerce.number({ message: `"${f.label}" must be a number` }).refine(Number.isFinite, { message: `"${f.label}" must be a number` });
    } else {
      base = z.string().trim().max(120);
    }
    const blankToUndefined = z.preprocess((v) => (v === '' || v === null ? undefined : v), f.required ? base : base.optional());
    shape[f.key] = f.required
      ? blankToUndefined.refine((v) => v !== undefined, { message: `"${f.label}" is required` })
      : blankToUndefined;
  }
  return z.object(shape).strip();
}

export const playerSportSchema = z.object({
  details: z.record(z.string(), z.unknown()).default({}),
});

export const playerListQuerySchema = z.object({
  sport: z.string().trim().optional(),
  city: z.string().trim().optional(),
  country: z.string().trim().optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});
