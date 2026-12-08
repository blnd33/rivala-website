/**
 * Production-safe, idempotent platform bootstrap: permissions and default roles,
 * feature flags, Iraq + launch cities, the nine launch sports with their rules and
 * ranking configuration, achievements, awards, categories and the current season.
 * It never overwrites rows an administrator has already edited.
 */
import { prisma, type Prisma } from '../../src/db';
import { syncRolesAndPermissions } from '../../src/modules/roles/service';
import { FLAG_DEFAULTS } from '../../src/modules/settings/service';
import { ACHIEVEMENTS, AWARDS, CITIES, COUNTRY, NEWS_CATEGORIES, PRODUCT_CATEGORIES, SPORTS, slugify } from './catalog';

export async function bootstrap(log = console.log) {
  await syncRolesAndPermissions(prisma);
  log('✓ permissions and default roles');

  for (const [key, d] of Object.entries(FLAG_DEFAULTS)) {
    await prisma.featureFlag.upsert({ where: { key }, update: {}, create: { key, enabled: d.enabled, description: d.description } });
  }
  log('✓ feature flags');

  const country = await prisma.country.upsert({ where: { code: COUNTRY.code }, update: {}, create: COUNTRY });
  for (const c of CITIES) {
    await prisma.city.upsert({ where: { slug: c.slug }, update: {}, create: { ...c, countryId: country.id } });
  }
  log(`✓ ${COUNTRY.name} and ${CITIES.length} cities`);

  for (const [i, s] of SPORTS.entries()) {
    if (await prisma.sport.findUnique({ where: { slug: s.slug } })) continue;
    await prisma.sport.create({
      data: {
        name: s.name,
        slug: s.slug,
        type: s.type,
        teamSize: s.teamSize,
        icon: s.icon,
        coverUrl: s.cover,
        description: s.description,
        scoringSchema: s.scoringSchema as Prisma.InputJsonValue,
        eventTypes: s.eventTypes as Prisma.InputJsonValue,
        sortOrder: i,
        rules: { create: [{ title: 'Official rules', body: s.rules }] },
        statDefinitions: { create: s.stats.map((st, j) => ({ key: st.key, label: st.label, unit: st.unit ?? null, sortOrder: j })) },
        registrationFields: {
          create: s.fields.map((f, j) => ({ key: f.key, label: f.label, type: f.type, options: f.options ?? [], required: f.required ?? false, sortOrder: j })),
        },
        rankingRules: {
          create: [{ method: s.ranking.method, parameters: s.ranking.parameters as Prisma.InputJsonValue, minMatches: s.ranking.minMatches }],
        },
      },
    });
  }
  log(`✓ ${SPORTS.length} sports`);

  for (const a of ACHIEVEMENTS) {
    await prisma.achievement.upsert({ where: { key: a.key }, update: {}, create: { ...a, criteria: a.criteria } });
  }
  for (const a of AWARDS) {
    const sport = a.sport ? await prisma.sport.findUnique({ where: { slug: a.sport } }) : null;
    await prisma.award.upsert({
      where: { key: a.key },
      update: {},
      create: { key: a.key, name: a.name, icon: a.icon, forTeams: a.forTeams ?? false, sportId: sport?.id ?? null },
    });
  }
  log(`✓ ${ACHIEVEMENTS.length} achievements and ${AWARDS.length} awards`);

  for (const [i, name] of NEWS_CATEGORIES.entries()) {
    await prisma.newsCategory.upsert({ where: { slug: slugify(name) }, update: {}, create: { name, slug: slugify(name), sortOrder: i } });
  }
  for (const [i, name] of PRODUCT_CATEGORIES.entries()) {
    await prisma.productCategory.upsert({ where: { slug: slugify(name) }, update: {}, create: { name, slug: slugify(name), sortOrder: i } });
  }
  log('✓ news and store categories');

  if ((await prisma.season.count()) === 0) {
    const year = new Date().getFullYear();
    await prisma.season.create({
      data: {
        name: `Season ${year}`,
        slug: `season-${year}`,
        startsAt: new Date(Date.UTC(year, 0, 1)),
        endsAt: new Date(Date.UTC(year, 11, 31, 23, 59, 59)),
        status: 'ACTIVE',
        carryover: { reset: 'soft', carryoverPercent: 50 },
      },
    });
    log(`✓ Season ${year} created and activated`);
  }
}

const isEntry = process.argv[1]?.replace(/\\/g, '/').endsWith('prisma/seed/bootstrap.ts');
if (isEntry) {
  bootstrap()
    .then(() => console.log('Bootstrap complete.'))
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
