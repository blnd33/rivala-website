/**
 * Creates (or promotes) the Super Administrator. Credentials are never stored in the
 * repository: they are typed interactively, or passed once via ADMIN_EMAIL,
 * ADMIN_USERNAME and ADMIN_PASSWORD for automated setups.
 */
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { SUPER_ADMIN_ROLE } from '@rivala/shared';
import { prisma } from '../src/db';
import { hashPassword } from '../src/modules/auth/passwords';
import { syncRolesAndPermissions } from '../src/modules/roles/service';

async function ask(rl: ReturnType<typeof createInterface>, q: string, hidden = false): Promise<string> {
  if (!hidden) return (await rl.question(q)).trim();
  // Hide typed characters for the password prompt.
  const out = stdout as unknown as { write: (s: string) => boolean };
  const original = out.write.bind(stdout);
  let muted = false;
  out.write = (s: string) => (muted ? true : original(s));
  const pending = rl.question(q);
  muted = true;
  const answer = await pending;
  muted = false;
  original('\n');
  return answer;
}

async function main() {
  const rl = createInterface({ input: stdin, output: stdout });
  const email = (process.env.ADMIN_EMAIL ?? (await ask(rl, 'Admin email: '))).toLowerCase();
  const username = (process.env.ADMIN_USERNAME ?? (await ask(rl, 'Admin username: '))).toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? (await ask(rl, 'Admin password (min 12 characters): ', true));
  rl.close();

  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.');
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) throw new Error('Username must be 3–30 letters, numbers, dots or underscores.');
  if (password.length < 12) throw new Error('The administrator password must be at least 12 characters.');

  await syncRolesAndPermissions(prisma);
  const role = await prisma.role.findUniqueOrThrow({ where: { key: SUPER_ADMIN_ROLE } });
  const existing = await prisma.user.findFirst({ where: { OR: [{ email }, { username }] } });
  if (existing) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: existing.id, roleId: role.id } },
      update: {},
      create: { userId: existing.id, roleId: role.id },
    });
    console.log(`Existing account ${existing.email} is now a Super Administrator. Its password was not changed.`);
    return;
  }
  await prisma.user.create({
    data: {
      email,
      username,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
      profile: { create: { fullName: 'RIVALA Administrator' } },
      roles: { create: [{ roleId: role.id }] },
    },
  });
  console.log(`Super Administrator ${email} created. Sign in at /login.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
