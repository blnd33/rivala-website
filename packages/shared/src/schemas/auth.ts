import { z } from 'zod';
import { LOCALES } from '../locales';

const PHONE = /^\+?[0-9]{8,15}$/;
const USERNAME = /^[a-zA-Z0-9_.]{3,30}$/;

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long');

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(100),
  username: z
    .string()
    .trim()
    .regex(USERNAME, 'Use 3–30 letters, numbers, dots or underscores'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ''))
    .pipe(z.string().regex(PHONE, 'Enter a valid phone number, e.g. +9647501234567')),
  password: passwordSchema,
  dateOfBirth: z.coerce
    .date()
    .refine((d) => d < new Date(), 'Date of birth must be in the past')
    .refine((d) => d.getFullYear() > 1900, 'Enter a valid date of birth'),
  countryId: z.string().uuid('Choose a country'),
  cityId: z.string().uuid('Choose a city'),
  locale: z.enum(LOCALES).default('en'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter your email or phone number'),
  password: z.string().min(1, 'Enter your password'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password: passwordSchema,
});

export const updateAccountSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  bio: z.string().trim().max(500).optional(),
  locale: z.enum(LOCALES).optional(),
  theme: z.enum(['dark', 'light']).optional(),
});
