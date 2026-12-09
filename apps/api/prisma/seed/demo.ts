/**
 * Development demonstration data. Refuses to run in production. Every root row is
 * flagged isDemo so `npm run db:purge:demo` can remove it cleanly.
 * Rankings are computed by replaying the generated match results through the same
 * Elo / points math the ranking engine uses, so tables, history and results agree.
 */
import { randomBytes } from 'node:crypto';
import { prisma, type Prisma } from '../../src/db';
import { hashPassword } from '../../src/modules/auth/passwords';
import { eloExpected, eloUpdate, rankStandings } from '../../src/modules/rankings/elo';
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

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to load demo data with NODE_ENV=production.');
  }
  if (await prisma.user.count({ where: { isDemo: true } })) {
    console.log('Demo data is already loaded. Run `npm run db:purge:demo` first to reload it.');
    return;
  }
  await bootstrap(() => undefined);

  const password = process.env.DEMO_PASSWORD ?? randomBytes(9).toString('base64url');
  const passwordHash = await hashPassword(password);

  const country = await prisma.country.findUniqueOrThrow({ where: { code: 'IQ' } });
  const cities = await prisma.city.findMany({ where: { countryId: country.id } });
  const cityBySlug = new Map(cities.map((c) => [c.slug, c]));
  const citySlugs = ['duhok', 'zakho', 'erbil', 'sulaymaniyah', 'halabja'];
  const sports = await prisma.sport.findMany({ include: { rankingRules: { where: { active: true } } } });
  const sportBySlug = new Map(sports.map((s) => [s.slug, s]));
  const playerRole = await prisma.role.findUniqueOrThrow({ where: { key: 'player' } });

  const season = (await prisma.season.findFirst({ where: { status: 'ACTIVE' } }))!;
  if (!(await prisma.season.findUnique({ where: { slug: 'season-2025' } }))) {
    await prisma.season.create({
      data: { name: 'Season 2025', slug: 'season-2025', startsAt: new Date(Date.UTC(2025, 0, 1)), endsAt: new Date(Date.UTC(2025, 11, 31)), status: 'CLOSED', publishedAt: new Date(Date.UTC(2026, 0, 3)) },
    });
  }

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
  console.log(`✓ ${players.length} players (password for every demo account: ${password})`);

  // ─────────── Sports per player ───────────
  const pools: Record<string, typeof players> = {};
  let cursor = 0;
  for (const [slug, size] of Object.entries(INDIVIDUAL_POOLS)) {
    pools[slug] = Array.from({ length: size }, (_, j) => players[(cursor + j) % players.length]);
    cursor += size - 2; // small overlap: some players compete in two sports
  }
  const details: Record<string, () => Record<string, unknown>> = {
    padel: () => ({ courtSide: pick(['Left', 'Right']), skillLevel: pick(['Intermediate', 'Advanced', 'Pro']) }),
    'table-tennis': () => ({ grip: pick(['Shakehand', 'Penhold']), skillLevel: pick(['Intermediate', 'Advanced']) }),
    snooker: () => ({ skillLevel: pick(['Intermediate', 'Advanced', 'Pro']), highestBreak: int(40, 128) }),
    '9-ball': () => ({ skillLevel: pick(['Intermediate', 'Advanced', 'Pro']) }),
    '10-ball': () => ({ skillLevel: pick(['Advanced', 'Pro']) }),
    'e-sports': () => ({ platform: pick(['PlayStation', 'Xbox', 'PC']), gamerTag: `RVL_${int(100, 999)}` }),
  };
  for (const [slug, pool] of Object.entries(pools)) {
    for (const p of pool) {
      await prisma.playerSport.upsert({
        where: { playerId_sportId: { playerId: p.id, sportId: sportBySlug.get(slug)!.id } },
        update: {},
        create: { playerId: p.id, sportId: sportBySlug.get(slug)!.id, details: details[slug]() as Prisma.InputJsonValue, isPrimary: true },
      });
    }
  }

  // ─────────── Teams ───────────
  const teams: { id: string; name: string; sport: string; members: string[] }[] = [];
  for (const [t, def] of TEAMS.entries()) {
    const members = [...new Set(Array.from({ length: 6 }, (_, j) => players[(t * 5 + j * 7 + 3) % players.length].id))];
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
            position: def.sport.startsWith('football') ? ['Goalkeeper', 'Defender', 'Defender', 'Midfielder', 'Midfielder', 'Forward'][j] : null,
            number: j + 1,
          })),
        },
      },
    });
    for (const playerId of members) {
      await prisma.playerSport.upsert({
        where: { playerId_sportId: { playerId, sportId: team.sportId } },
        update: {},
        create: { playerId, sportId: team.sportId, details: { currentTeam: def.name } },
      });
    }
    teams.push({ id: team.id, name: def.name, sport: def.sport, members });
  }
  const teamByName = new Map(teams.map((t) => [t.name, t]));
  console.log(`✓ ${teams.length} teams`);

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
  console.log(`✓ ${venues.length} venues`);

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
  console.log('✓ 5 tournaments with registrations and sponsors');

  // ─────────── Matches, results and rankings ───────────
  const venueForSport = (slug: string) => venues.find((v) => VENUES.find((d) => d.name === v.name)!.sports.includes(slug)) ?? null;
  const history: Prisma.RankingHistoryCreateManyInput[] = [];
  const wins = new Map<string, number>();
  let matchCount = 0;

  // Individual & doubles sports: replay results through Elo (or points) in date order.
  for (const [slug, pool] of Object.entries(pools)) {
    const sport = sportBySlug.get(slug)!;
    const rule = sport.rankingRules[0];
    const params = rule.parameters as { initial?: number; kFactor?: number; perWin?: number; perLoss?: number };
    const initial = params.initial ?? 1200;
    const rating = new Map(pool.map((p) => [p.id, initial]));
    const snapshot = new Map<string, number>(); // ratings 7 days ago, for movement arrows
    const record = new Map(pool.map((p) => [p.id, { m: 0, w: 0, l: 0, streak: 0 }]));
    const doubles = sport.type === 'DOUBLES';
    const total = pool.length * 2;
    const dates = Array.from({ length: total }, () => int(2, 110)).sort((a, b) => b - a);
    let snapped = false;
    for (const d of dates) {
      if (!snapped && d < 7) {
        rating.forEach((v, k) => snapshot.set(k, v));
        snapped = true;
      }
      const chosen = sample(pool, doubles ? 4 : 2);
      const home = doubles ? chosen.slice(0, 2) : chosen.slice(0, 1);
      const away = doubles ? chosen.slice(2) : chosen.slice(1);
      const s = (side: typeof home) => side.reduce((a, p) => a + skill.get(p.id)!, 0) / side.length;
      const homeWon = rng() < eloExpected(s(home), s(away));
      const score = scorers[slug](homeWon);
      const when = daysAgo(d, int(16, 22));
      const match = await prisma.match.create({
        data: {
          sportId: sport.id, seasonId: season.id, venueId: venueForSport(slug)?.id ?? null, status: 'COMPLETED', isDemo: true,
          scheduledAt: when, startedAt: when, endedAt: new Date(when.getTime() + 75 * 60_000), createdAt: when,
          participants: { create: [...home.map((p) => ({ side: 'HOME' as const, playerId: p.id, confirmedAt: when })), ...away.map((p) => ({ side: 'AWAY' as const, playerId: p.id, confirmedAt: when }))] },
        },
      });
      await prisma.matchResult.create({
        data: {
          matchId: match.id, status: 'APPROVED', approvedKey: match.id, homeScore: score.home, awayScore: score.away,
          winnerSide: homeWon ? 'HOME' : 'AWAY', breakdown: score.breakdown as Prisma.InputJsonValue, approvedAt: match.endedAt,
        },
      });
      matchCount++;
      let homeDelta: number;
      if (rule.method === 'TOURNAMENT_POINTS') {
        homeDelta = homeWon ? params.perWin ?? 25 : params.perLoss ?? -15;
      } else {
        homeDelta = eloUpdate({ home: home.map((p) => rating.get(p.id)!), away: away.map((p) => rating.get(p.id)!), score: homeWon ? 1 : 0, k: params.kFactor ?? 32 }).homeDelta;
      }
      const opp = (side: typeof home) => side.map((p) => p.name).join(' & ');
      for (const [side, won, delta, other] of [[home, homeWon, homeDelta, away], [away, !homeWon, rule.method === 'TOURNAMENT_POINTS' ? (homeWon ? params.perLoss ?? -15 : params.perWin ?? 25) : -homeDelta, home]] as const) {
        for (const p of side) {
          const before = rating.get(p.id)!;
          rating.set(p.id, before + delta);
          const r = record.get(p.id)!;
          r.m++;
          if (won) { r.w++; r.streak = r.streak > 0 ? r.streak + 1 : 1; wins.set(p.id, (wins.get(p.id) ?? 0) + 1); }
          else { r.l++; r.streak = r.streak < 0 ? r.streak - 1 : -1; }
          history.push({
            sportId: sport.id, seasonId: season.id, playerId: p.id, matchId: match.id, pointsBefore: before, pointsAfter: before + delta,
            reason: `${won ? 'Won' : 'Lost'} ${score.home}-${score.away} vs ${opp(other)} (${rule.method === 'ELO' || rule.method === 'PERFORMANCE' ? 'Elo' : 'points'} ${delta >= 0 ? '+' : ''}${delta})`,
            createdAt: match.endedAt!,
          });
        }
      }
    }
    if (!snapped) rating.forEach((v, k) => snapshot.set(k, v));
    // Rankings: global and per city
    const scopes: { scope: 'GLOBAL' | 'CITY'; ref: string; members: typeof pool }[] = [
      { scope: 'GLOBAL', ref: 'global', members: pool },
      ...[...new Set(pool.map((p) => p.cityId))].map((cityId) => ({ scope: 'CITY' as const, ref: cityId, members: pool.filter((p) => p.cityId === cityId) })),
    ];
    for (const sc of scopes) {
      const now = rankStandings(sc.members.map((p) => ({ id: p.id, points: rating.get(p.id)! })));
      const before = rankStandings(sc.members.map((p) => ({ id: p.id, points: snapshot.get(p.id)! })));
      for (const row of now) {
        const r = record.get(row.id)!;
        await prisma.ranking.create({
          data: {
            sportId: sport.id, seasonId: season.id, scope: sc.scope, scopeRef: sc.ref, playerId: row.id, position: row.position,
            previousPosition: before.find((b) => b.id === row.id)!.position, points: row.points, matches: r.m, wins: r.w, losses: r.l,
            streak: r.streak, provisional: r.m < rule.minMatches,
          },
        });
      }
    }
  }

  // Team sports: season points, plus the in-progress Zakho Cup and the completed volleyball league.
  const goals = () => int(0, 4);
  const teamSports = ['football-7v7', 'football-11v11', 'volleyball', 'e-sports'];
  for (const slug of teamSports) {
    const sport = sportBySlug.get(slug)!;
    const group = teams.filter((t) => t.sport === slug);
    const pts = new Map(group.map((t) => [t.id, 0]));
    const snap = new Map<string, number>();
    const rec = new Map(group.map((t) => [t.id, { m: 0, w: 0, l: 0, d: 0, streak: 0 }]));
    const fixtures: [typeof group[number], typeof group[number], number][] = [];
    for (let i = 0; i < group.length; i++) for (let j = 0; j < group.length; j++) if (i !== j) fixtures.push([group[i], group[j], int(8, 100)]);
    fixtures.sort((a, b) => b[2] - a[2]);
    let snapped = false;
    for (const [home, away, d] of fixtures) {
      if (!snapped && d < 7) { pts.forEach((v, k) => snap.set(k, v)); snapped = true; }
      let hs: number, as: number, breakdown: Record<string, unknown> = {};
      if (slug === 'volleyball') {
        const s = scorers.volleyball(rng() < 0.5);
        hs = s.home; as = s.away; breakdown = s.breakdown;
      } else if (slug === 'e-sports') {
        const s = scorers['e-sports'](rng() < 0.5);
        hs = s.home; as = s.away;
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
      await prisma.matchResult.create({
        data: { matchId: match.id, status: 'APPROVED', approvedKey: match.id, homeScore: hs, awayScore: as, winnerSide, breakdown: breakdown as Prisma.InputJsonValue, approvedAt: match.endedAt },
      });
      if (slug.startsWith('football')) {
        const events: Prisma.MatchEventCreateManyInput[] = [];
        for (const [side, n, team] of [['HOME', hs, home], ['AWAY', as, away]] as const) {
          for (let g = 0; g < n; g++) events.push({ matchId: match.id, type: 'goal', side, playerId: pick(team.members), minute: int(2, 88) });
        }
        if (rng() < 0.6) events.push({ matchId: match.id, type: 'yellow_card', side: pick(['HOME', 'AWAY'] as const), playerId: pick([...home.members, ...away.members]), minute: int(10, 85) });
        if (events.length) await prisma.matchEvent.createMany({ data: events });
      }
      matchCount++;
      const award = (team: typeof home, mine: number, theirs: number) => {
        if (slug === 'volleyball') return mine === 3 ? (theirs === 2 ? 2 : 3) : theirs === 3 && mine === 2 ? 1 : 0;
        return mine > theirs ? 3 : mine === theirs ? 1 : 0;
      };
      for (const [team, mine, theirs, other] of [[home, hs, as, away], [away, as, hs, home]] as const) {
        const before = pts.get(team.id)!;
        const gained = award(team, mine, theirs);
        pts.set(team.id, before + gained);
        const r = rec.get(team.id)!;
        r.m++;
        if (mine > theirs) { r.w++; r.streak = r.streak > 0 ? r.streak + 1 : 1; }
        else if (mine < theirs) { r.l++; r.streak = r.streak < 0 ? r.streak - 1 : -1; }
        else { r.d++; r.streak = 0; }
        history.push({
          sportId: sport.id, seasonId: season.id, teamId: team.id, matchId: match.id, pointsBefore: before, pointsAfter: before + gained,
          reason: `${mine > theirs ? 'Won' : mine < theirs ? 'Lost' : 'Drew'} ${mine}-${theirs} vs ${other.name} (+${gained} season points)`,
          createdAt: match.endedAt!,
        });
      }
    }
    if (!snapped) pts.forEach((v, k) => snap.set(k, v));
    const nowRank = rankStandings(group.map((t) => ({ id: t.id, points: pts.get(t.id)! })));
    const beforeRank = rankStandings(group.map((t) => ({ id: t.id, points: snap.get(t.id)! })));
    for (const row of nowRank) {
      const r = rec.get(row.id)!;
      await prisma.ranking.create({
        data: {
          sportId: sport.id, seasonId: season.id, scope: 'GLOBAL', teamId: row.id, position: row.position,
          previousPosition: beforeRank.find((b) => b.id === row.id)!.position, points: row.points, matches: r.m, wins: r.w,
          losses: r.l, draws: r.d, streak: r.streak, provisional: r.m < 3,
        },
      });
    }
  }
  await prisma.rankingHistory.createMany({ data: history });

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
  console.log(`✓ ${matchCount} completed matches, 3 live, 8 upcoming, ${history.length} ranking history entries`);

  // ─────────── Achievements & awards ───────────
  const ach = new Map((await prisma.achievement.findMany()).map((x) => [x.key, x.id]));
  const playerAch: Prisma.PlayerAchievementCreateManyInput[] = [];
  for (const [playerId, w] of wins) {
    playerAch.push({ playerId, achievementId: ach.get('first-victory')!, earnedAt: daysAgo(int(30, 100)) });
    if (w >= 10) playerAch.push({ playerId, achievementId: ach.get('wins-10')!, earnedAt: daysAgo(int(1, 30)) });
  }
  const globalTop = await prisma.ranking.findMany({ where: { scope: 'GLOBAL', playerId: { not: null }, position: { lte: 10 } } });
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
  console.log(`✓ ${playerAch.length} player achievements, 1 team title, 1 award`);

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
  console.log(`✓ ${NEWS.length} news articles`);

  // ─────────── Homepage settings ───────────
  const topPadel = await prisma.ranking.findFirst({ where: { scope: 'GLOBAL', sport: { slug: 'padel' }, playerId: { not: null } }, orderBy: { position: 'asc' } });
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
  console.log('✓ homepage banners and featured content');
  console.log(`\nDemo data loaded. Sign in as any demo player, e.g. ${players[0].name.toLowerCase().replace(' ', '.')}@demo.rivala.app / ${password}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
