/**
 * Development demonstration data. Refuses to run in production. Every root row is
 * flagged isDemo so `npm run db:purge:demo` can remove it cleanly.
 * Rankings come from the ranking engine itself: last season's results are applied and the
 * season closed, the current season is activated (carrying ratings over), and this season's
 * approved results are applied in date order, exactly as approvals will in production.
 */
import { randomBytes } from 'node:crypto';
import { prisma, type Prisma } from '../../src/db';
import { hashPassword } from '../../src/modules/auth/passwords';
import { eloExpected } from '../../src/modules/rankings/elo';
import { applyResult } from '../../src/modules/rankings/engine';
import { activateSeason } from '../../src/modules/seasons/service';
import { invalidateSettings } from '../../src/modules/settings/service';
import { bootstrap } from './bootstrap';
import { slugify } from './catalog';
import { EXTRA_NAMES, HERO_BANNERS, INDIVIDUAL_POOLS, NEWS, PORTRAITS, TEAMS, VENUES } from './demo-data';

const DAY = 86_400_000;
const now = Date.now();
const daysAgo = (d: number, h = 18) => new Date(Math.floor((now - d * DAY) / DAY) * DAY + h * 3_600_000);
const daysAhead = (d: number, h = 19) => daysAgo(-d, h);

// Deterministic randomness so every developer gets the same demo world.
let seed = 20261208;
function rng() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const pick = <T>(arr: T[]) => arr[Math.floor(rng() * arr.length)];
function sample<T>(arr: T[], n: number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(rng() * copy.length), 1)[0]);
  return out;
}

// ─────────── Score generators per sport (winner first, then mapped to home/away) ───────────
type Score = { home: number; away: number; breakdown: Record<string, unknown> };

function setsScore(homeWon: boolean, toWin: number, setFor: (winnerTakes: boolean) => [number, number]): Score {
  const loserSets = int(0, toWin - 1);
  const sets: [number, number][] = [];
  const order = [...Array(toWin).fill(true), ...Array(loserSets).fill(false)];
  // The winner always takes the last set.
  const middle = order.slice(0, -1).sort(() => rng() - 0.5);
  for (const winnerTakes of [...middle, true]) {
    const [w, l] = setFor(winnerTakes);
    const [a, b] = winnerTakes ? [w, l] : [l, w];
    sets.push(homeWon ? [a, b] : [b, a]);
  }
  return { home: homeWon ? toWin : loserSets, away: homeWon ? loserSets : toWin, breakdown: { sets } };
}

const scorers: Record<string, (homeWon: boolean) => Score> = {
  padel: (hw) => setsScore(hw, 2, () => pick<[number, number]>([[6, int(0, 4)], [7, 5], [7, 6]])),
  'table-tennis': (hw) => setsScore(hw, 3, () => pick<[number, number]>([[11, int(3, 9)], [12, 10], [11, int(5, 9)]])),
  volleyball: (hw) => {
    const s = setsScore(hw, 3, () => [25, int(15, 23)]);
    return { ...s, breakdown: { sets: (s.breakdown.sets as number[][]).map((p, i, all) => (i === 4 && all.length === 5 ? p.map((v) => (v === 25 ? 15 : Math.min(v, 13))) : p)) } };
  },
  snooker: (hw) => {
    const loser = int(0, 3);
    const frames = Array.from({ length: 4 + loser }, (_, i) => {
      const winnerFrame = i >= loser;
      const big = int(55, 110);
      const small = int(5, 50);
      const [w, l] = winnerFrame ? [big, small] : [small, big];
      return hw ? [w, l] : [l, w];
    });
    return { home: hw ? 4 : loser, away: hw ? loser : 4, breakdown: { frames } };
  },
  '9-ball': (hw) => { const l = int(1, 6); return { home: hw ? 7 : l, away: hw ? l : 7, breakdown: {} }; },
  '10-ball': (hw) => { const l = int(1, 7); return { home: hw ? 8 : l, away: hw ? l : 8, breakdown: {} }; },
  'e-sports': (hw) => { const w = int(2, 6); const l = int(0, w - 1); return { home: hw ? w : l, away: hw ? l : w, breakdown: {} }; },
};

/** Loads the demo world. Returns false when demo data is already present. */
export async function seedDemo(log: (msg: string) => void = console.log): Promise<boolean> {
  seed = 20261208;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to load demo data with NODE_ENV=production.');
  }
  if (await prisma.user.count({ where: { isDemo: true } })) {
    log('Demo data is already loaded. Run `npm run db:purge:demo` first to reload it.');
    return false;
  }
  await bootstrap(() => undefined);

  const password = process.env.DEMO_PASSWORD || randomBytes(9).toString('base64url');
  const passwordHash = await hashPassword(password);

  const country = await prisma.country.findUniqueOrThrow({ where: { code: 'IQ' } });
  const cities = await prisma.city.findMany({ where: { countryId: country.id } });
  const cityBySlug = new Map(cities.map((c) => [c.slug, c]));
  const citySlugs = ['duhok', 'zakho', 'erbil', 'sulaymaniyah', 'halabja'];
  const sports = await prisma.sport.findMany({ include: { rankingRules: { where: { active: true } }, registrationFields: { orderBy: { sortOrder: 'asc' } } } });
  const sportBySlug = new Map(sports.map((s) => [s.slug, s]));
  const playerRole = await prisma.role.findUniqueOrThrow({ where: { key: 'player' } });

  const season = (await prisma.season.findFirst({ where: { status: 'ACTIVE' } }))!;
  const captainRole = await prisma.role.findUniqueOrThrow({ where: { key: 'team_captain' } });

  // ─────────── Players ───────────
  const names = [...PORTRAITS.map((p) => ({ ...p })), ...EXTRA_NAMES.map(([first, last]) => ({ first, last, photo: null as string | null }))];
  const skill = new Map<string, number>();
  const players: { id: string; userId: string; name: string; cityId: string }[] = [];
  const usernames = new Set<string>();
  for (const [i, n] of names.entries()) {
    let username = `${n.first}.${n.last}`.toLowerCase();
    if (usernames.has(username)) username = `${username}${i}`;
    usernames.add(username);
    const city = cityBySlug.get(citySlugs[i % citySlugs.length])!;
    const createdAt = daysAgo(int(1, 75), int(8, 22));
    const user = await prisma.user.create({
      data: {
        email: `${username}@demo.rivala.app`,
        username,
        phone: `+96475${String(10000000 + i * 7919).slice(0, 8)}`,
        passwordHash,
        isDemo: true,
        identityVerified: i < 12,
        emailVerifiedAt: createdAt,
        createdAt,
        lastLoginAt: daysAgo(int(0, 20)),
        profile: {
          create: {
            fullName: `${n.first} ${n.last}`,
            dateOfBirth: new Date(Date.UTC(int(1990, 2007), int(0, 11), int(1, 28))),
            countryId: country.id,
            cityId: city.id,
            avatarUrl: n.photo,
            bio: `${city.name} based competitor on RIVALA.`,
          },
        },
        player: { create: { isDemo: true, createdAt } },
        roles: { create: [{ roleId: playerRole.id }] },
      },
      include: { player: true },
    });
    players.push({ id: user.player!.id, userId: user.id, name: `${n.first} ${n.last}`, cityId: city.id });
    skill.set(user.player!.id, 1000 + rng() * 600);
  }
  log(`✓ ${players.length} players (password for every demo account: ${password})`);

  // ─────────── Sports per player ───────────
  const pools: Record<string, typeof players> = {};
  let cursor = 0;
  for (const [slug, size] of Object.entries(INDIVIDUAL_POOLS)) {
    pools[slug] = Array.from({ length: size }, (_, j) => players[(cursor + j) % players.length]);
    cursor += size - 2; // small overlap: some players compete in two sports
  }
  // Answers drawn from each sport's own registration fields, so they pass the same validation as real ones.
  const answersFor = (fields: { key: string; type: string; options: string[]; required: boolean }[], given: Record<string, unknown> = {}) => {
    const out: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.key in given) out[f.key] = given[f.key];
      else if (f.type === 'SELECT') out[f.key] = pick(f.options);
      else if (f.type === 'NUMBER') out[f.key] = int(20, 120);
      else if (f.required) out[f.key] = 'RIVALA';
    }
    return out as Prisma.InputJsonValue;
  };
  const hasPrimary = new Set<string>();
  const registerSport = async (playerId: string, slug: string, given: Record<string, unknown> = {}) => {
    const sport = sportBySlug.get(slug)!;
    const isPrimary = !hasPrimary.has(playerId);
    hasPrimary.add(playerId);
    await prisma.playerSport.upsert({
      where: { playerId_sportId: { playerId, sportId: sport.id } },
      update: {},
      create: { playerId, sportId: sport.id, details: answersFor(sport.registrationFields, given), isPrimary },
    });
  };
  for (const [slug, pool] of Object.entries(pools)) {
    for (const p of pool) await registerSport(p.id, slug);
  }

  // ─────────── Teams ───────────
  const teams: { id: string; name: string; sport: string; members: string[] }[] = [];
  const placed = new Map<string, Set<string>>(); // sport → players already in a team of it
  const footballPositions = ['Goalkeeper', 'Defender', 'Defender', 'Midfielder', 'Midfielder', 'Forward'];
  for (const [t, def] of TEAMS.entries()) {
    const used = placed.get(def.sport) ?? new Set<string>();
    placed.set(def.sport, used);
    const members: string[] = [];
    for (let j = 0; members.length < 6 && j < players.length * 2; j++) {
      const id = players[(t * 5 + j * 7 + 3) % players.length].id;
      if (!used.has(id) && !members.includes(id)) members.push(id);
    }
    members.forEach((id) => used.add(id));
    const team = await prisma.team.create({
      data: {
        name: def.name,
        slug: slugify(def.name),
        sportId: sportBySlug.get(def.sport)!.id,
        countryId: country.id,
        cityId: cityBySlug.get(def.city)!.id,
        description: `${def.name} compete in ${sportBySlug.get(def.sport)!.name} out of ${cityBySlug.get(def.city)!.name}.`,
        isDemo: true,
        createdAt: daysAgo(int(60, 90)),
        members: {
          create: members.map((playerId, j) => ({
            playerId,
            role: j === 0 ? 'CAPTAIN' : j === 1 ? 'VICE_CAPTAIN' : 'MEMBER',
            position: def.sport.startsWith('football') ? footballPositions[j] : null,
            number: j + 1,
          })),
        },
      },
    });
    for (const [j, playerId] of members.entries()) {
      await registerSport(playerId, def.sport, def.sport.startsWith('football') ? { position: footballPositions[j], currentTeam: def.name } : {});
    }
    const captainUser = players.find((p) => p.id === members[0])!.userId;
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: captainUser, roleId: captainRole.id } },
      update: {},
      create: { userId: captainUser, roleId: captainRole.id },
    });
    teams.push({ id: team.id, name: def.name, sport: def.sport, members });
  }
  const teamByName = new Map(teams.map((t) => [t.name, t]));
  log(`✓ ${teams.length} teams`);

  // ─────────── Venues ───────────
  const venues: { id: string; name: string }[] = [];
  for (const v of VENUES) {
    venues.push(
      await prisma.venue.create({
        data: {
          name: v.name, slug: slugify(v.name), coverUrl: v.cover, countryId: country.id, cityId: cityBySlug.get(v.city)!.id,
          address: v.address, latitude: v.lat, longitude: v.lng, phone: v.phone, openingHours: v.hours, verified: v.verified,
          isDemo: true, sports: { create: v.sports.map((s) => ({ sportId: sportBySlug.get(s)!.id })) },
        },
      }),
    );
  }
  const venueByName = new Map(venues.map((v) => [v.name, v]));
  log(`✓ ${venues.length} venues`);

  // ─────────── Tournaments ───────────
  const sponsors = await Promise.all(
    ['Peak Sportswear', 'Arena Energy', 'Mountain Mobile'].map((name) => prisma.sponsor.create({ data: { name, isDemo: true } })),
  );
  const mkTournament = (data: Omit<Prisma.TournamentUncheckedCreateInput, 'slug' | 'isDemo' | 'seasonId'>) =>
    prisma.tournament.create({ data: { ...data, slug: slugify(data.name), isDemo: true, seasonId: season.id } });

  const padelChamp = await mkTournament({
    name: 'Duhok Padel Championship', sportId: sportBySlug.get('padel')!.id, venueId: venueByName.get('Duhok Padel Club')!.id,
    cityId: cityBySlug.get('duhok')!.id, format: 'SINGLE_ELIMINATION', participantKind: 'DOUBLES', status: 'REGISTRATION_OPEN',
    registrationOpensAt: daysAgo(10), registrationClosesAt: daysAhead(8), startsAt: daysAhead(12, 16), endsAt: daysAhead(14, 22),
    maxParticipants: 32, entryFee: 25000, prizePool: '2,000,000 IQD', coverUrl: sportBySlug.get('padel')!.coverUrl,
    description: 'Thirty-two pairs, three days, one title. Seeded by current padel Elo ratings.',
    rules: 'Best of three sets with tie-break at 6-6. Golden point at deuce.',
  });
  const zakhoCup = await mkTournament({
    name: 'Zakho 7-a-side Cup', sportId: sportBySlug.get('football-7v7')!.id, venueId: venueByName.get('Zakho Arena')!.id,
    cityId: cityBySlug.get('zakho')!.id, format: 'GROUPS_KNOCKOUT', participantKind: 'TEAM', status: 'IN_PROGRESS',
    registrationOpensAt: daysAgo(40), registrationClosesAt: daysAgo(10), startsAt: daysAgo(6, 19), endsAt: daysAhead(4, 22),
    maxParticipants: 8, entryFee: 150000, prizePool: '3,500,000 IQD', coverUrl: sportBySlug.get('football-7v7')!.coverUrl,
    description: 'Group stage under the Zakho Arena lights, followed by a knockout finals night.',
  });
  const cueMasters = await mkTournament({
    name: 'Erbil Cue Masters', sportId: sportBySlug.get('snooker')!.id, venueId: venueByName.get('Erbil Cue Lounge')!.id,
    cityId: cityBySlug.get('erbil')!.id, format: 'SINGLE_ELIMINATION', participantKind: 'INDIVIDUAL', status: 'UPCOMING',
    registrationOpensAt: daysAhead(5), registrationClosesAt: daysAhead(25), startsAt: daysAhead(30, 15), endsAt: daysAhead(32, 23),
    maxParticipants: 16, prizePool: '1,500,000 IQD + high-break prize', coverUrl: sportBySlug.get('snooker')!.coverUrl,
    description: 'Best-of-seven frames to a best-of-eleven final.',
  });
  const esportsOpen = await mkTournament({
    name: 'Kurdistan E-Sports Open', sportId: sportBySlug.get('e-sports')!.id, venueId: venueByName.get('Halabja Game Hub')!.id,
    cityId: cityBySlug.get('halabja')!.id, format: 'DOUBLE_ELIMINATION', participantKind: 'INDIVIDUAL', status: 'REGISTRATION_OPEN',
    registrationOpensAt: daysAgo(5), registrationClosesAt: daysAhead(15), startsAt: daysAhead(20, 17), endsAt: daysAhead(21, 23),
    maxParticipants: 64, entryFee: 10000, prizePool: '1,000,000 IQD', coverUrl: sportBySlug.get('e-sports')!.coverUrl,
    description: 'Sixty-four players, two-legged ties and a stage final.',
  });
  const volleyLeague = await mkTournament({
    name: 'Sulaymaniyah Volleyball League', sportId: sportBySlug.get('volleyball')!.id, venueId: venueByName.get('Sulaymaniyah Sports City')!.id,
    cityId: cityBySlug.get('sulaymaniyah')!.id, format: 'LEAGUE', participantKind: 'TEAM', status: 'COMPLETED',
    registrationOpensAt: daysAgo(90), registrationClosesAt: daysAgo(65), startsAt: daysAgo(60), endsAt: daysAgo(20),
    maxParticipants: 8, prizePool: '1,200,000 IQD', coverUrl: sportBySlug.get('volleyball')!.coverUrl,
    description: 'A home-and-away league finishing with a five-set decider.',
  });
  await prisma.tournamentSponsor.createMany({
    data: [
      { tournamentId: padelChamp.id, sponsorId: sponsors[0].id, tier: 'title' },
      { tournamentId: zakhoCup.id, sponsorId: sponsors[1].id, tier: 'title' },
      { tournamentId: esportsOpen.id, sponsorId: sponsors[2].id, tier: 'partner' },
    ],
  });
  // Registrations
  const padelPool = pools.padel;
  for (let i = 0; i + 1 < 8; i += 2) {
    await prisma.tournamentParticipant.create({ data: { tournamentId: padelChamp.id, playerId: padelPool[i].id, partnerId: padelPool[i + 1].id, status: 'APPROVED' } });
  }
  await prisma.tournamentParticipant.create({ data: { tournamentId: padelChamp.id, playerId: padelPool[8].id, partnerId: padelPool[9].id, status: 'PENDING' } });
  for (const p of pools['e-sports']) await prisma.tournamentParticipant.create({ data: { tournamentId: esportsOpen.id, playerId: p.id, status: 'APPROVED' } });
  const cupTeams = teams.filter((t) => t.sport === 'football-7v7');
  for (const t of cupTeams) await prisma.tournamentParticipant.create({ data: { tournamentId: zakhoCup.id, teamId: t.id, status: 'APPROVED', checkedInAt: daysAgo(6) } });
  const cupStage = await prisma.tournamentStage.create({ data: { tournamentId: zakhoCup.id, name: 'Group stage', kind: 'GROUPS', order: 1 } });
  const cupGroup = await prisma.tournamentGroup.create({ data: { stageId: cupStage.id, name: 'Group A' } });
  const volleyTeams = teams.filter((t) => t.sport === 'volleyball');
  for (const [i, t] of volleyTeams.entries()) {
    await prisma.tournamentParticipant.create({ data: { tournamentId: volleyLeague.id, teamId: t.id, status: 'APPROVED', finalPlace: i + 1 } });
  }
  log('✓ 5 tournaments with registrations and sponsors');

  // ─────────── Matches, results and rankings ───────────
  const venueForSport = (slug: string) => venues.find((v) => VENUES.find((d) => d.name === v.name)!.sports.includes(slug)) ?? null;
  let matchCount = 0;

  /** Plays one individual or doubles match between random members of the pool and stores the approved result. */
  async function playIndividual(slug: string, pool: typeof players, when: Date, seasonId: string) {
    const sport = sportBySlug.get(slug)!;
    const doubles = sport.type === 'DOUBLES';
    const chosen = sample(pool, doubles ? 4 : 2);
    const home = doubles ? chosen.slice(0, 2) : chosen.slice(0, 1);
    const away = doubles ? chosen.slice(2) : chosen.slice(1);
    const s = (side: typeof home) => side.reduce((a, p) => a + skill.get(p.id)!, 0) / side.length;
    const homeWon = rng() < eloExpected(s(home), s(away));
    const score = scorers[slug](homeWon);
    const match = await prisma.match.create({
      data: {
        sportId: sport.id, seasonId, venueId: venueForSport(slug)?.id ?? null, status: 'COMPLETED', isDemo: true,
        scheduledAt: when, startedAt: when, endedAt: new Date(when.getTime() + 75 * 60_000), createdAt: when,
        participants: { create: [...home.map((p) => ({ side: 'HOME' as const, playerId: p.id, confirmedAt: when })), ...away.map((p) => ({ side: 'AWAY' as const, playerId: p.id, confirmedAt: when }))] },
      },
    });
    const result = await prisma.matchResult.create({
      data: {
        matchId: match.id, status: 'APPROVED', approvedKey: match.id, homeScore: score.home, awayScore: score.away,
        winnerSide: homeWon ? 'HOME' : 'AWAY', breakdown: score.breakdown as Prisma.InputJsonValue, approvedAt: match.endedAt,
      },
    });
    matchCount++;
    return { id: result.id, at: match.endedAt! };
  }

  /** Applies approved results through the ranking engine in the order they were approved. */
  async function applyAll(results: { id: string; at: Date }[]) {
    results.sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
    for (const r of results) await prisma.$transaction((tx) => applyResult(tx, r.id), { timeout: 60_000 });
  }

  // Last season: a shorter run of individual results, then closed, so this season starts from carryover.
  // Skipped when that season already exists, so real data is never reopened.
  const year = season.startsAt.getUTCFullYear() - 1;
  const priorExists = await prisma.season.findUnique({ where: { slug: `season-${year}` } });
  if (!priorExists && (await prisma.ranking.count({ where: { seasonId: season.id } })) === 0) {
    await prisma.season.update({ where: { id: season.id }, data: { status: 'DRAFT' } });
    const prior = await prisma.season.create({
      data: {
        name: `Season ${year}`, slug: `season-${year}`, startsAt: new Date(Date.UTC(year, 0, 1)), endsAt: new Date(Date.UTC(year, 11, 31, 23, 59, 59)),
        status: 'ACTIVE', publishedAt: new Date(Date.UTC(year, 0, 1)), carryover: { reset: 'soft', carryoverPercent: 50 },
      },
    });
    const lastSeason: { id: string; at: Date }[] = [];
    for (const [slug, pool] of Object.entries(pools)) {
      for (let i = 0; i < pool.length; i++) {
        lastSeason.push(await playIndividual(slug, pool, new Date(Date.UTC(year, 0, 1) + int(20, 340) * DAY + int(16, 21) * 3_600_000), prior.id));
      }
    }
    await applyAll(lastSeason);
    await prisma.season.update({ where: { id: prior.id }, data: { status: 'CLOSED' } });
    const activated = await activateSeason({ id: null }, season.id);
    log(`✓ Season ${year} closed with ${lastSeason.length} results; ${activated.carried.rows} ratings carried into ${season.name}`);
  }

  // This season.
  const thisSeason: { id: string; at: Date }[] = [];
  for (const [slug, pool] of Object.entries(pools)) {
    const dates = Array.from({ length: pool.length * 2 }, () => int(2, 110)).sort((a, b) => b - a);
    for (const d of dates) thisSeason.push(await playIndividual(slug, pool, daysAgo(d, int(16, 22)), season.id));
  }

  // Team sports: a double round-robin, part of it inside the Zakho Cup and the volleyball league.
  const goals = () => int(0, 4);
  for (const slug of ['football-7v7', 'football-11v11', 'volleyball']) {
    const sport = sportBySlug.get(slug)!;
    const group = teams.filter((t) => t.sport === slug);
    const fixtures: [typeof group[number], typeof group[number], number][] = [];
    for (let i = 0; i < group.length; i++) for (let j = 0; j < group.length; j++) if (i !== j) fixtures.push([group[i], group[j], int(8, 100)]);
    fixtures.sort((a, b) => b[2] - a[2]);
    for (const [home, away, d] of fixtures) {
      let hs: number, as: number, breakdown: Record<string, unknown> = {};
      if (slug === 'volleyball') {
        const sc = scorers.volleyball(rng() < 0.5);
        hs = sc.home; as = sc.away; breakdown = sc.breakdown;
      } else {
        hs = goals(); as = goals();
      }
      const when = daysAgo(d, int(17, 21));
      const inCup = slug === 'football-7v7' && d < 7;
      const inLeague = slug === 'volleyball';
      const match = await prisma.match.create({
        data: {
          sportId: sport.id, seasonId: season.id, venueId: venueForSport(slug)?.id ?? null, status: 'COMPLETED', isDemo: true,
          tournamentId: inCup ? zakhoCup.id : inLeague ? volleyLeague.id : null, stageId: inCup ? cupStage.id : null, groupId: inCup ? cupGroup.id : null,
          scheduledAt: when, startedAt: when, endedAt: new Date(when.getTime() + 100 * 60_000), createdAt: when,
          participants: { create: [{ side: 'HOME', teamId: home.id, confirmedAt: when }, { side: 'AWAY', teamId: away.id, confirmedAt: when }] },
        },
      });
      const winnerSide = hs === as ? null : hs > as ? 'HOME' : 'AWAY';
      const result = await prisma.matchResult.create({
        data: { matchId: match.id, status: 'APPROVED', approvedKey: match.id, homeScore: hs, awayScore: as, winnerSide, breakdown: breakdown as Prisma.InputJsonValue, approvedAt: match.endedAt },
      });
      thisSeason.push({ id: result.id, at: match.endedAt! });
      if (slug.startsWith('football')) {
        const events: Prisma.MatchEventCreateManyInput[] = [];
        for (const [side, n, team] of [['HOME', hs, home], ['AWAY', as, away]] as const) {
          for (let g = 0; g < n; g++) events.push({ matchId: match.id, type: 'goal', side, playerId: pick(team.members), minute: int(2, 88) });
        }
        if (rng() < 0.6) events.push({ matchId: match.id, type: 'yellow_card', side: pick(['HOME', 'AWAY'] as const), playerId: pick([...home.members, ...away.members]), minute: int(10, 85) });
        if (events.length) await prisma.matchEvent.createMany({ data: events });
      }
      matchCount++;
    }
  }
  await applyAll(thisSeason);
  const historyCount = await prisma.rankingHistory.count({ where: { seasonId: season.id } });
  const wins = new Map<string, number>();
  for (const r of await prisma.ranking.findMany({ where: { seasonId: season.id, scope: 'GLOBAL', playerId: { not: null }, wins: { gt: 0 } } })) {
    wins.set(r.playerId!, (wins.get(r.playerId!) ?? 0) + r.wins);
  }

  // Open team offers: a join request and an invitation waiting for an answer.
  const looking = players.filter((p) => !placed.get('football-7v7')!.has(p.id)).slice(0, 2);
  const sevens = teams.filter((t) => t.sport === 'football-7v7');
  for (const [i, p] of looking.entries()) {
    await registerSport(p.id, 'football-7v7', { position: 'Midfielder' });
    const team = sevens[i % sevens.length];
    const captainUserId = players.find((x) => x.id === team.members[0])!.userId;
    await prisma.teamInvitation.create({
      data: {
        teamId: team.id, playerId: p.id, kind: i === 0 ? 'REQUEST' : 'INVITE', expiresAt: daysAhead(12),
        message: i === 0 ? 'I can cover midfield on match nights.' : 'We need a midfielder for the cup. Join us?',
        createdById: i === 0 ? p.userId : captainUserId, createdAt: daysAgo(2),
      },
    });
  }

  // Live matches
  const [eagles, citadel] = [teamByName.get('Zakho Eagles')!, teamByName.get('Erbil Citadel FC')!];
  const liveCup = await prisma.match.create({
    data: {
      sportId: sportBySlug.get('football-7v7')!.id, seasonId: season.id, tournamentId: zakhoCup.id, stageId: cupStage.id, groupId: cupGroup.id,
      venueId: venueByName.get('Zakho Arena')!.id, status: 'LIVE', isDemo: true, scheduledAt: new Date(now - 38 * 60_000), startedAt: new Date(now - 38 * 60_000),
      liveScore: { home: 2, away: 1, minute: 38, period: 2 },
      participants: { create: [{ side: 'HOME', teamId: eagles.id }, { side: 'AWAY', teamId: citadel.id }] },
    },
  });
  await prisma.matchEvent.createMany({
    data: [
      { matchId: liveCup.id, type: 'goal', side: 'HOME', playerId: eagles.members[4], minute: 7 },
      { matchId: liveCup.id, type: 'goal', side: 'AWAY', playerId: citadel.members[5], minute: 19 },
      { matchId: liveCup.id, type: 'yellow_card', side: 'AWAY', playerId: citadel.members[2], minute: 24 },
      { matchId: liveCup.id, type: 'goal', side: 'HOME', playerId: eagles.members[3], minute: 33 },
    ],
  });
  const [a, b, c, d2] = sample(pools.padel, 4);
  await prisma.match.create({
    data: {
      sportId: sportBySlug.get('padel')!.id, seasonId: season.id, venueId: venueByName.get('Duhok Padel Club')!.id, status: 'LIVE', isDemo: true,
      scheduledAt: new Date(now - 50 * 60_000), startedAt: new Date(now - 50 * 60_000), liveScore: { home: 1, away: 0, sets: [[6, 4], [3, 2]] },
      participants: { create: [{ side: 'HOME', playerId: a.id }, { side: 'HOME', playerId: b.id }, { side: 'AWAY', playerId: c.id }, { side: 'AWAY', playerId: d2.id }] },
    },
  });
  const [s1, s2] = sample(pools.snooker, 2);
  await prisma.match.create({
    data: {
      sportId: sportBySlug.get('snooker')!.id, seasonId: season.id, venueId: venueByName.get('Erbil Cue Lounge')!.id, status: 'LIVE', isDemo: true,
      scheduledAt: new Date(now - 95 * 60_000), startedAt: new Date(now - 95 * 60_000), liveScore: { home: 2, away: 2, frames: [[78, 12], [9, 64], [71, 40], [33, 69]] },
      participants: { create: [{ side: 'HOME', playerId: s1.id }, { side: 'AWAY', playerId: s2.id }] },
    },
  });

  // Upcoming fixtures
  const upcoming: [string, number][] = [['table-tennis', 1], ['9-ball', 2], ['e-sports', 3], ['10-ball', 4], ['table-tennis', 6], ['snooker', 9]];
  for (const [slug, inDays] of upcoming) {
    const [x, y] = sample(pools[slug], 2);
    await prisma.match.create({
      data: {
        sportId: sportBySlug.get(slug)!.id, seasonId: season.id, venueId: venueForSport(slug)?.id ?? null, status: 'SCHEDULED', isDemo: true,
        scheduledAt: daysAhead(inDays, int(17, 21)), participants: { create: [{ side: 'HOME', playerId: x.id }, { side: 'AWAY', playerId: y.id }] },
      },
    });
  }
  await prisma.match.create({
    data: {
      sportId: sportBySlug.get('football-7v7')!.id, seasonId: season.id, tournamentId: zakhoCup.id, stageId: cupStage.id, groupId: cupGroup.id,
      venueId: venueByName.get('Zakho Arena')!.id, status: 'SCHEDULED', isDemo: true, scheduledAt: daysAhead(2, 20), round: 'Group A · Matchday 3',
      participants: { create: [{ side: 'HOME', teamId: teamByName.get('Duhok Lions')!.id }, { side: 'AWAY', teamId: eagles.id }] },
    },
  });
  const [h11, a11] = teams.filter((t) => t.sport === 'football-11v11');
  await prisma.match.create({
    data: {
      sportId: sportBySlug.get('football-11v11')!.id, seasonId: season.id, venueId: venueByName.get('Sulaymaniyah Sports City')!.id, status: 'SCHEDULED',
      isDemo: true, scheduledAt: daysAhead(5, 18), participants: { create: [{ side: 'HOME', teamId: h11.id }, { side: 'AWAY', teamId: a11.id }] },
    },
  });
  log(`✓ ${matchCount} completed matches, 3 live, 8 upcoming, ${historyCount} ranking history entries this season`);

  // ─────────── Achievements & awards ───────────
  const ach = new Map((await prisma.achievement.findMany()).map((x) => [x.key, x.id]));
  const playerAch: Prisma.PlayerAchievementCreateManyInput[] = [];
  for (const [playerId, w] of wins) {
    playerAch.push({ playerId, achievementId: ach.get('first-victory')!, earnedAt: daysAgo(int(30, 100)) });
    if (w >= 10) playerAch.push({ playerId, achievementId: ach.get('wins-10')!, earnedAt: daysAgo(int(1, 30)) });
  }
  const globalTop = await prisma.ranking.findMany({ where: { seasonId: season.id, scope: 'GLOBAL', playerId: { not: null }, position: { lte: 10 } } });
  const seen = new Set(playerAch.map((x) => `${x.playerId}:${x.achievementId}`));
  for (const r of globalTop) {
    for (const key of r.position === 1 ? ['top-10', 'rank-1'] : ['top-10']) {
      const k = `${r.playerId}:${ach.get(key)}`;
      if (!seen.has(k)) { seen.add(k); playerAch.push({ playerId: r.playerId!, achievementId: ach.get(key)!, earnedAt: daysAgo(int(1, 20)) }); }
    }
  }
  for (const p of pools['e-sports']) {
    const k = `${p.id}:${ach.get('first-tournament')}`;
    if (!seen.has(k)) { seen.add(k); playerAch.push({ playerId: p.id, achievementId: ach.get('first-tournament')!, earnedAt: daysAgo(4) }); }
  }
  await prisma.playerAchievement.createMany({ data: playerAch, skipDuplicates: true });
  const champion = volleyTeams[0];
  await prisma.teamAchievement.create({ data: { teamId: champion.id, achievementId: ach.get('tournament-champion')!, earnedAt: daysAgo(20), context: { tournament: volleyLeague.name } } });
  const potT = await prisma.award.findUniqueOrThrow({ where: { key: 'player-of-the-tournament' } });
  await prisma.awardWinner.create({ data: { awardId: potT.id, playerId: champion.members[0], tournamentId: volleyLeague.id, seasonId: season.id, awardedAt: daysAgo(20) } });
  log(`✓ ${playerAch.length} player achievements, 1 team title, 1 award`);

  // ─────────── News ───────────
  const cats = new Map((await prisma.newsCategory.findMany()).map((x) => [x.name, x.id]));
  for (const [i, n] of NEWS.entries()) {
    await prisma.newsArticle.create({
      data: {
        title: n.title, slug: slugify(n.title), excerpt: n.excerpt, content: n.body, coverUrl: n.cover, categoryId: cats.get(n.category)!,
        status: 'PUBLISHED', publishedAt: daysAgo(i * 3 + 1, 10), isDemo: true,
      },
    });
  }
  log(`✓ ${NEWS.length} news articles`);

  // ─────────── Homepage settings ───────────
  const topPadel = await prisma.ranking.findFirst({ where: { seasonId: season.id, scope: 'GLOBAL', sport: { slug: 'padel' }, playerId: { not: null }, position: { not: null } }, orderBy: { position: 'asc' } });
  if (topPadel) await prisma.player.update({ where: { id: topPadel.playerId! }, data: { headline: 'Unbeaten run on the glass courts of Duhok' } });
  await prisma.platformSetting.upsert({
    where: { key: 'homepage' },
    update: {},
    create: {
      key: 'homepage',
      value: {
        banners: HERO_BANNERS,
        featuredPlayerId: topPadel?.playerId ?? null,
        featuredVenueIds: venues.slice(0, 4).map((v) => v.id),
        featuredTournamentIds: [padelChamp.id],
      },
    },
  });
  invalidateSettings();
  void cueMasters;
  log('✓ homepage banners and featured content');
  log(`\nDemo data loaded. Sign in as any demo player, e.g. ${players[0].name.toLowerCase().replace(' ', '.')}@demo.rivala.app / ${password}`);
  return true;
}

if (process.argv[1]?.endsWith('demo.ts')) {
  seedDemo()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
