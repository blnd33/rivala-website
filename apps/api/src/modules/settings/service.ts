import { z } from 'zod';
import { LOCALES, MODULE_FLAGS, type PublicSettingsDto } from '@rivala/shared';
import { prisma, type Prisma } from '../../db';
import { notFound } from '../../lib/errors';
import { writeAudit } from '../../lib/audit';

const url = z.string().url();
const optionalUrl = url.nullable().default(null);

/** Every setting the Super Admin can change, with its validation and default. */
export const SETTING_SCHEMAS = {
  branding: z.object({
    name: z.string().trim().min(1).max(40).default('RIVALA'),
    slogan: z.string().trim().max(80).default('Two Rivals. One Arena.'),
    logoUrl: optionalUrl,
    faviconUrl: optionalUrl,
    colors: z
      .object({ accent: z.string().regex(/^#[0-9a-fA-F]{6}$/), secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/) })
      .default({ accent: '#EC2743', secondary: '#294755' }),
  }),
  homepage: z.object({
    banners: z.array(z.object({ imageUrl: url, alt: z.string().trim().max(160) })).max(8).default([]),
    featuredPlayerId: z.string().uuid().nullable().default(null),
    featuredVenueIds: z.array(z.string().uuid()).max(12).default([]),
    featuredTournamentIds: z.array(z.string().uuid()).max(12).default([]),
  }),
  contact: z.object({
    email: z.string().email().nullable().default(null),
    phone: z.string().trim().max(30).nullable().default(null),
    address: z.string().trim().max(200).nullable().default(null),
  }),
  socials: z
    .array(z.object({ platform: z.enum(['instagram', 'facebook', 'x', 'tiktok', 'youtube', 'snapchat', 'telegram']), url }))
    .max(10)
    .default([]),
  seo: z.object({
    title: z.string().trim().max(70).default('RIVALA — Two Rivals. One Arena.'),
    description: z
      .string()
      .trim()
      .max(170)
      .default('Compete, climb the rankings and build your sports legacy on RIVALA, the competitive sports platform for Kurdistan.'),
  }),
  maintenance: z.object({
    enabled: z.boolean().default(false),
    message: z.string().trim().max(300).default('RIVALA is getting an upgrade. We will be back shortly.'),
  }),
  locales: z.array(z.enum(LOCALES)).min(1).default([...LOCALES]),
  registration: z.object({
    open: z.boolean().default(true),
    minAge: z.number().int().min(0).max(99).default(13),
  }),
  teams: z.object({
    /** Roster limit = the sport's team size × this factor. */
    rosterFactor: z.number().min(1).max(5).default(2),
    invitationDays: z.number().int().min(1).max(90).default(14),
    transferCooldownDays: z.number().int().min(0).max(365).default(14),
  }),
  uploads: z.object({
    maxBytes: z.number().int().min(100_000).max(20_000_000).default(5_242_880),
  }),
  monetization: z.object({
    storeCommissionPercent: z.number().min(0).max(100).default(0),
    tournamentFeePercent: z.number().min(0).max(100).default(0),
    premiumProfilesEnabled: z.boolean().default(false),
    paidSubscriptionsEnabled: z.boolean().default(false),
  }),
} as const;

export type SettingKey = keyof typeof SETTING_SCHEMAS;
type SettingValue<K extends SettingKey> = z.infer<(typeof SETTING_SCHEMAS)[K]>;

export const FLAG_DEFAULTS: Record<string, { enabled: boolean; description: string }> = {
  ...Object.fromEntries(
    MODULE_FLAGS.map((k) => [k, { enabled: false, description: `Show the ${k.split('.')[1]} module on the website` }]),
  ),
  'store.cashOnDelivery': { enabled: true, description: 'Allow cash on delivery orders' },
  'auth.google': { enabled: false, description: 'Allow sign-in with Google' },
  'auth.apple': { enabled: false, description: 'Allow sign-in with Apple' },
};

export function isSettingKey(key: string): key is SettingKey {
  return key in SETTING_SCHEMAS;
}

// In-process cache, invalidated on every write. Single API instance in Phase 1.
let cache: { settings: Map<string, unknown>; flags: Map<string, boolean> } | null = null;

async function load() {
  if (cache) return cache;
  const [settings, flags] = await Promise.all([prisma.platformSetting.findMany(), prisma.featureFlag.findMany()]);
  cache = {
    settings: new Map(settings.map((s) => [s.key, s.value])),
    flags: new Map(flags.map((f) => [f.key, f.enabled])),
  };
  return cache;
}

export function invalidateSettings() {
  cache = null;
}

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const { settings } = await load();
  const schema = SETTING_SCHEMAS[key] as unknown as z.ZodType<SettingValue<K>>;
  // Object settings fill missing fields from field defaults; array settings carry their own default.
  const empty = SETTING_SCHEMAS[key] instanceof z.ZodObject ? {} : undefined;
  const parsed = schema.safeParse(settings.get(key) ?? empty);
  return parsed.success ? parsed.data : schema.parse(empty);
}

export async function getAllSettings() {
  const entries = await Promise.all((Object.keys(SETTING_SCHEMAS) as SettingKey[]).map(async (k) => [k, await getSetting(k)] as const));
  return Object.fromEntries(entries) as { [K in SettingKey]: SettingValue<K> };
}

export async function updateSetting(actor: { id: string; ip?: string }, key: string, value: unknown) {
  if (!isSettingKey(key)) throw notFound('Setting');
  const parsed = SETTING_SCHEMAS[key].parse(value);
  const before = await getSetting(key);
  await prisma.$transaction(async (tx) => {
    await tx.platformSetting.upsert({
      where: { key },
      update: { value: parsed as Prisma.InputJsonValue },
      create: { key, value: parsed as Prisma.InputJsonValue },
    });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'setting.update', entity: 'PlatformSetting', entityId: key, before, after: parsed });
  });
  invalidateSettings();
  return parsed;
}

export async function getFlags(): Promise<Record<string, boolean>> {
  const { flags } = await load();
  return Object.fromEntries(Object.entries(FLAG_DEFAULTS).map(([k, d]) => [k, flags.get(k) ?? d.enabled]));
}

export async function listFlags() {
  const flags = await getFlags();
  return Object.entries(FLAG_DEFAULTS).map(([key, d]) => ({ key, description: d.description, enabled: flags[key] }));
}

export async function setFlag(actor: { id: string; ip?: string }, key: string, enabled: boolean) {
  if (!(key in FLAG_DEFAULTS)) throw notFound('Feature flag');
  const before = (await getFlags())[key];
  await prisma.$transaction(async (tx) => {
    await tx.featureFlag.upsert({
      where: { key },
      update: { enabled },
      create: { key, enabled, description: FLAG_DEFAULTS[key].description },
    });
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, action: 'flag.update', entity: 'FeatureFlag', entityId: key, before: { enabled: before }, after: { enabled } });
  });
  invalidateSettings();
  return { key, enabled };
}

export async function getPublicSettings(): Promise<PublicSettingsDto> {
  const s = await getAllSettings();
  return {
    branding: { name: s.branding.name, slogan: s.branding.slogan, logoUrl: s.branding.logoUrl, faviconUrl: s.branding.faviconUrl },
    contact: s.contact,
    socials: s.socials,
    seo: s.seo,
    maintenance: s.maintenance,
    locales: s.locales,
    uploads: { maxBytes: s.uploads.maxBytes },
    flags: await getFlags(),
  };
}
