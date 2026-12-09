import type { MeDto, RegisterInput } from '@rivala/shared';
import { prisma } from '../../db';
import { config } from '../../config';
import { mailer } from '../../adapters/mailer';
import { AppError, badRequest, conflict, notFound, unauthenticated } from '../../lib/errors';
import { burnPasswordCheck, hashPassword, verifyPassword } from './passwords';
import { createSession, hashToken, newToken } from './sessions';
import { permissionsForRoles } from '../roles/service';
import { getSetting } from '../settings/service';
import { notificationCreate, notify } from '../notifications/service';

const RESET_TTL_MS = 30 * 60 * 1000;

interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export function normalizePhone(value: string): string {
  return value.replace(/[\s\-()]/g, '');
}

/** Whole years between a birth date and a day, counted on the calendar (a birthday today counts). */
function ageOn(birth: Date, day: Date) {
  const years = day.getFullYear() - birth.getUTCFullYear();
  const beforeBirthday = day.getMonth() < birth.getUTCMonth() || (day.getMonth() === birth.getUTCMonth() && day.getDate() < birth.getUTCDate());
  return beforeBirthday ? years - 1 : years;
}

export async function register(input: RegisterInput, meta: ClientMeta) {
  const email = input.email.toLowerCase();
  const username = input.username.toLowerCase();
  const phone = normalizePhone(input.phone);

  const rules = await getSetting('registration');
  if (!rules.open) throw new AppError(403, 'REGISTRATION_CLOSED', 'Registration is closed at the moment.');
  if (ageOn(input.dateOfBirth, new Date()) < rules.minAge) {
    const message = `You must be at least ${rules.minAge} to join.`;
    throw badRequest('TOO_YOUNG', message, { dateOfBirth: message });
  }

  const city = await prisma.city.findUnique({ where: { id: input.cityId } });
  if (!city || city.countryId !== input.countryId || !city.enabled) {
    throw badRequest('INVALID_CITY', 'Choose a city in the selected country.', { cityId: 'Choose a city in the selected country' });
  }
  const clash = await prisma.user.findFirst({
    where: { OR: [{ email }, { username }, { phone }] },
    select: { email: true, username: true, phone: true },
  });
  if (clash?.email === email) throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
  if (clash?.username === username) throw conflict('USERNAME_TAKEN', 'This username is already taken.');
  if (clash?.phone === phone) throw conflict('PHONE_TAKEN', 'An account with this phone number already exists.');

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        username,
        phone,
        passwordHash,
        locale: input.locale,
        profile: {
          create: {
            fullName: input.fullName,
            dateOfBirth: input.dateOfBirth,
            countryId: input.countryId,
            cityId: input.cityId,
          },
        },
        player: { create: {} },
        roles: { create: [{ role: { connect: { key: 'player' } } }] },
      },
      include: { player: { select: { rivalaId: true } } },
    });
    const rivalaId = created.player?.rivalaId ?? '';
    await notify(tx, created.id, {
      type: 'account.welcome',
      title: 'Welcome to RIVALA',
      body: `Your Rivala ID is ${rivalaId}. It stays with you in every sport and season.`,
      link: '/account',
      data: { rivalaId },
    });
    return created;
  });
  const { token } = await createSession(user.id, meta);
  return { userId: user.id, token };
}

/** Accepts an email, a phone number or a username. */
export async function login(identifier: string, password: string, meta: ClientMeta) {
  const id = identifier.trim().toLowerCase();
  const where = id.includes('@') ? { email: id } : /^\+?[\d\s\-()]+$/.test(id) ? { phone: normalizePhone(id) } : { username: id };
  const user = await prisma.user.findFirst({ where: { ...where, deletedAt: null } });
  if (!user) {
    await burnPasswordCheck(password);
    throw unauthenticated('INVALID_CREDENTIALS', 'Incorrect email, phone or password.');
  }
  if (!(await verifyPassword(user.passwordHash, password))) {
    throw unauthenticated('INVALID_CREDENTIALS', 'Incorrect email, phone or password.');
  }
  if (user.status === 'SUSPENDED') throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended.');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const { token } = await createSession(user.id, meta);
  return { userId: user.id, token };
}

export async function getMe(userId: string): Promise<MeDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: { include: { city: true, country: true } },
      player: true,
      roles: { include: { role: true } },
    },
  });
  if (!user) throw notFound('User');
  const roles = user.roles.map((r) => r.role.key).sort();
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    phone: user.phone,
    status: user.status,
    locale: user.locale,
    theme: user.theme,
    rivalaId: user.player?.rivalaId ?? null,
    profile: user.profile
      ? {
          fullName: user.profile.fullName,
          avatarUrl: user.profile.avatarUrl,
          bio: user.profile.bio,
          city: user.profile.city?.name ?? null,
          country: user.profile.country?.name ?? null,
        }
      : null,
    roles,
    permissions: await permissionsForRoles(prisma, roles),
  };
}

export async function updateAccount(
  userId: string,
  input: { fullName?: string; bio?: string; locale?: string; theme?: string },
) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      locale: input.locale,
      theme: input.theme,
      profile:
        input.fullName !== undefined || input.bio !== undefined
          ? { update: { fullName: input.fullName, bio: input.bio } }
          : undefined,
    },
  });
  return getMe(userId);
}

export async function listSessions(userId: string, currentSessionId: string) {
  const sessions = await prisma.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: 'desc' },
  });
  return sessions.map((s) => ({
    id: s.id,
    userAgent: s.userAgent,
    ip: s.ip,
    createdAt: s.createdAt.toISOString(),
    lastUsedAt: s.lastUsedAt.toISOString(),
    current: s.id === currentSessionId,
  }));
}

export async function revokeSession(userId: string, sessionId: string) {
  const { count } = await prisma.session.deleteMany({ where: { id: sessionId, userId } });
  if (count === 0) throw notFound('Session');
}

export async function logout(sessionId: string) {
  await prisma.session.deleteMany({ where: { id: sessionId } });
}

export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findFirst({ where: { email: email.toLowerCase(), deletedAt: null } });
  if (!user || user.status === 'SUSPENDED') return;
  const token = newToken();
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) },
  });
  const link = `${config.primaryWebOrigin}/reset-password?token=${encodeURIComponent(token)}`;
  await mailer.send({
    to: user.email,
    subject: 'Reset your RIVALA password',
    text: `Someone asked to reset the password for your RIVALA account.\n\nOpen this link within 30 minutes to choose a new password:\n${link}\n\nIf this wasn't you, you can ignore this email.`,
    link,
  });
}

export async function resetPassword(token: string, password: string) {
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw badRequest('INVALID_TOKEN', 'This reset link is invalid or has expired. Request a new one.');
  }
  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.session.deleteMany({ where: { userId: record.userId } }),
    prisma.notification.create(
      notificationCreate(record.userId, {
        type: 'account.password_changed',
        title: 'Your password was changed',
        body: 'You were signed out everywhere. If this wasn\'t you, reset your password again and contact support.',
        link: '/account',
      }),
    ),
  ]);
}
