/**
 * Platform configuration created by `npm run db:bootstrap`. This is not demo data:
 * it is the starting catalog every installation needs, and admins can edit all of it.
 */
const img = (id: string, w = 1600) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;
export { img };

export const COUNTRY = { name: 'Iraq', code: 'IQ' };

export const CITIES = [
  { name: 'Duhok', slug: 'duhok' },
  { name: 'Zakho', slug: 'zakho' },
  { name: 'Erbil', slug: 'erbil' },
  { name: 'Sulaymaniyah', slug: 'sulaymaniyah' },
  { name: 'Halabja', slug: 'halabja' },
];

type Method = 'ELO' | 'TOURNAMENT_POINTS' | 'SEASONAL' | 'PERFORMANCE' | 'CUSTOM';

export interface SportSeed {
  name: string;
  slug: string;
  type: 'INDIVIDUAL' | 'DOUBLES' | 'TEAM';
  teamSize: number;
  icon: string;
  cover: string;
  description: string;
  rules: string;
  scoringSchema: Record<string, unknown>;
  eventTypes: { key: string; label: string }[];
  ranking: { method: Method; parameters: Record<string, unknown>; minMatches: number };
  stats: { key: string; label: string; unit?: string }[];
  fields: { key: string; label: string; type: 'TEXT' | 'SELECT' | 'NUMBER'; options?: string[]; required?: boolean }[];
}

const footballEvents = [
  { key: 'goal', label: 'Goal' },
  { key: 'assist', label: 'Assist' },
  { key: 'yellow_card', label: 'Yellow card' },
  { key: 'red_card', label: 'Red card' },
  { key: 'substitution', label: 'Substitution' },
  { key: 'save', label: 'Save' },
];
const footballStats = [
  { key: 'goals', label: 'Goals' },
  { key: 'assists', label: 'Assists' },
  { key: 'cleanSheets', label: 'Clean sheets' },
  { key: 'yellowCards', label: 'Yellow cards' },
  { key: 'redCards', label: 'Red cards' },
];
const footballFields = [
  { key: 'position', label: 'Preferred position', type: 'SELECT' as const, options: ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'], required: true },
  { key: 'foot', label: 'Preferred foot', type: 'SELECT' as const, options: ['Right', 'Left', 'Both'] },
  { key: 'currentTeam', label: 'Current team', type: 'TEXT' as const },
];
const seasonalPoints = { method: 'SEASONAL' as const, parameters: { win: 3, draw: 1, loss: 0, tournamentBonus: { champion: 10, runnerUp: 6, semiFinal: 3 } }, minMatches: 3 };
const cueFields = [
  { key: 'skillLevel', label: 'Skill level', type: 'SELECT' as const, options: ['Beginner', 'Intermediate', 'Advanced', 'Pro'] },
  { key: 'highestBreak', label: 'Highest break', type: 'NUMBER' as const },
];

export const SPORTS: SportSeed[] = [
  {
    name: 'Football 7v7', slug: 'football-7v7', type: 'TEAM', teamSize: 7, icon: 'football', cover: img('1431324155629-1a6deb1dec8d'),
    description: 'Fast small-sided football on 7-a-side pitches across Kurdistan.',
    rules: 'Two halves of 25 minutes. Rolling substitutions. No offside. Kick-ins replace throw-ins.',
    scoringSchema: { unit: 'goals', periods: 2, periodMinutes: 25, allowDraw: true },
    eventTypes: footballEvents, ranking: seasonalPoints, stats: footballStats, fields: footballFields,
  },
  {
    name: 'Football 11v11', slug: 'football-11v11', type: 'TEAM', teamSize: 11, icon: 'football', cover: img('1522778119026-d647f0596c20'),
    description: 'Full-sided football under standard laws of the game.',
    rules: 'Two halves of 45 minutes. Five substitutions. IFAB Laws of the Game apply.',
    scoringSchema: { unit: 'goals', periods: 2, periodMinutes: 45, allowDraw: true },
    eventTypes: footballEvents, ranking: seasonalPoints, stats: footballStats, fields: footballFields,
  },
  {
    name: 'Padel', slug: 'padel', type: 'DOUBLES', teamSize: 2, icon: 'padel', cover: img('1770230901556-4e1c0bacfb09'),
    description: 'Doubles padel. Rankings follow each player, whoever their partner is.',
    rules: 'Best of three sets. Tie-break at 6-6. Golden point at deuce in league play.',
    scoringSchema: { unit: 'sets', bestOf: 3, gamesPerSet: 6, tieBreakAt: 6 },
    eventTypes: [{ key: 'set', label: 'Set' }, { key: 'game', label: 'Game' }, { key: 'point', label: 'Point' }],
    ranking: { method: 'ELO', parameters: { initial: 1200, kFactor: 32, provisionalKFactor: 48, doubles: 'team-average' }, minMatches: 5 },
    stats: [{ key: 'setsWon', label: 'Sets won' }, { key: 'gamesWon', label: 'Games won' }, { key: 'tieBreaksWon', label: 'Tie-breaks won' }],
    fields: [
      { key: 'courtSide', label: 'Preferred court side', type: 'SELECT', options: ['Left', 'Right', 'Both'], required: true },
      { key: 'skillLevel', label: 'Skill level', type: 'SELECT', options: ['Beginner', 'Intermediate', 'Advanced', 'Pro'] },
      { key: 'preferredPartner', label: 'Preferred partner', type: 'TEXT' },
    ],
  },
  {
    name: 'Volleyball', slug: 'volleyball', type: 'TEAM', teamSize: 6, icon: 'volleyball', cover: img('1612872087720-bb876e2e67d1'),
    description: 'Indoor six-a-side volleyball leagues and cups.',
    rules: 'Best of five sets to 25 points, fifth set to 15. Win by two.',
    scoringSchema: { unit: 'sets', bestOf: 5, pointsPerSet: 25, finalSetPoints: 15 },
    eventTypes: [{ key: 'set', label: 'Set' }, { key: 'point', label: 'Point' }, { key: 'timeout', label: 'Timeout' }],
    ranking: { method: 'SEASONAL', parameters: { win30: 3, win32: 2, loss23: 1, loss03: 0 }, minMatches: 3 },
    stats: [{ key: 'kills', label: 'Kills' }, { key: 'blocks', label: 'Blocks' }, { key: 'aces', label: 'Aces' }],
    fields: [{ key: 'position', label: 'Position', type: 'SELECT', options: ['Setter', 'Outside hitter', 'Opposite', 'Middle blocker', 'Libero'] }],
  },
  {
    name: 'Table Tennis', slug: 'table-tennis', type: 'INDIVIDUAL', teamSize: 1, icon: 'table-tennis', cover: img('1534158914592-062992fbe900'),
    description: 'Singles table tennis with Elo-based rankings.',
    rules: 'Best of five games to 11 points. Win by two. Service alternates every two points.',
    scoringSchema: { unit: 'games', bestOf: 5, pointsPerGame: 11 },
    eventTypes: [{ key: 'game', label: 'Game' }, { key: 'point', label: 'Point' }],
    ranking: { method: 'ELO', parameters: { initial: 1200, kFactor: 32, provisionalKFactor: 48 }, minMatches: 5 },
    stats: [{ key: 'gamesWon', label: 'Games won' }, { key: 'pointsWon', label: 'Points won' }],
    fields: [
      { key: 'grip', label: 'Grip', type: 'SELECT', options: ['Shakehand', 'Penhold'] },
      { key: 'skillLevel', label: 'Skill level', type: 'SELECT', options: ['Beginner', 'Intermediate', 'Advanced', 'Pro'] },
    ],
  },
  {
    name: 'Snooker', slug: 'snooker', type: 'INDIVIDUAL', teamSize: 1, icon: 'snooker', cover: img('1760903192559-17dc111d31e3'),
    description: 'Snooker frames and centuries, ranked by performance.',
    rules: 'Matches are best of seven frames unless the tournament says otherwise. WPBSA rules apply.',
    scoringSchema: { unit: 'frames', bestOf: 7 },
    eventTypes: [{ key: 'frame', label: 'Frame' }, { key: 'break', label: 'Break' }, { key: 'foul', label: 'Foul' }],
    ranking: { method: 'ELO', parameters: { initial: 1200, kFactor: 24, frameMarginBonus: 2 }, minMatches: 4 },
    stats: [{ key: 'framesWon', label: 'Frames won' }, { key: 'highestBreak', label: 'Highest break' }, { key: 'centuries', label: 'Century breaks' }],
    fields: cueFields,
  },
  {
    name: 'American 9-Ball', slug: '9-ball', type: 'INDIVIDUAL', teamSize: 1, icon: 'pool', cover: img('1575553939928-d03b21323afe'),
    description: 'Rotation pool. Pocket the 9 to win the rack.',
    rules: 'Race to 7 racks, alternate break, call shot on the 9 is not required. WPA rules apply.',
    scoringSchema: { unit: 'racks', raceTo: 7 },
    eventTypes: [{ key: 'rack', label: 'Rack' }, { key: 'break_and_run', label: 'Break and run' }, { key: 'foul', label: 'Foul' }],
    ranking: { method: 'ELO', parameters: { initial: 1200, kFactor: 28 }, minMatches: 4 },
    stats: [{ key: 'racksWon', label: 'Racks won' }, { key: 'breakAndRuns', label: 'Break and runs' }],
    fields: cueFields.slice(0, 1),
  },
  {
    name: 'American 10-Ball', slug: '10-ball', type: 'INDIVIDUAL', teamSize: 1, icon: 'pool', cover: img('1599685315659-bc876da49fe5'),
    description: 'Call-shot rotation pool for the most precise cueists.',
    rules: 'Race to 8 racks, call shot on every ball, alternate break. WPA rules apply.',
    scoringSchema: { unit: 'racks', raceTo: 8 },
    eventTypes: [{ key: 'rack', label: 'Rack' }, { key: 'break_and_run', label: 'Break and run' }, { key: 'foul', label: 'Foul' }],
    ranking: { method: 'PERFORMANCE', parameters: { initial: 1200, kFactor: 28, rackMarginWeight: 0.15 }, minMatches: 4 },
    stats: [{ key: 'racksWon', label: 'Racks won' }, { key: 'breakAndRuns', label: 'Break and runs' }],
    fields: cueFields.slice(0, 1),
  },
  {
    name: 'E-Sports', slug: 'e-sports', type: 'INDIVIDUAL', teamSize: 1, icon: 'esports', cover: img('1504450758481-7338eba7524a'),
    description: 'Competitive football simulation and fighting titles, 1v1 on console.',
    rules: 'Two legs, aggregate score, away goals do not count. Platform and title set per tournament.',
    scoringSchema: { unit: 'goals', legs: 2, allowDraw: false },
    eventTypes: [{ key: 'goal', label: 'Goal' }, { key: 'leg', label: 'Leg' }],
    ranking: { method: 'TOURNAMENT_POINTS', parameters: { initial: 1000, perWin: 25, perLoss: -15, champion: 150, runnerUp: 90 }, minMatches: 5 },
    stats: [{ key: 'goalsFor', label: 'Goals for' }, { key: 'goalsAgainst', label: 'Goals against' }],
    fields: [
      { key: 'platform', label: 'Platform', type: 'SELECT', options: ['PlayStation', 'Xbox', 'PC'], required: true },
      { key: 'gamerTag', label: 'Gamer tag', type: 'TEXT', required: true },
    ],
  },
];

export const ACHIEVEMENTS = [
  { key: 'first-victory', name: 'First Victory', description: 'Won your first official match.', icon: 'swords', tier: 'bronze', criteria: { metric: 'wins', gte: 1 } },
  { key: 'first-tournament', name: 'First Tournament', description: 'Played in your first tournament.', icon: 'flag', tier: 'bronze', criteria: { metric: 'tournaments', gte: 1 } },
  { key: 'tournament-champion', name: 'Tournament Champion', description: 'Won a tournament.', icon: 'trophy', tier: 'gold', criteria: { metric: 'tournamentWins', gte: 1 } },
  { key: 'city-champion', name: 'City Champion', description: 'Finished a season ranked #1 in your city.', icon: 'building', tier: 'gold', criteria: { metric: 'seasonCityRank', lte: 1 } },
  { key: 'national-champion', name: 'National Champion', description: 'Finished a season ranked #1 in your country.', icon: 'crown', tier: 'platinum', criteria: { metric: 'seasonCountryRank', lte: 1 } },
  { key: 'wins-10', name: '10 Wins', description: 'Won 10 official matches.', icon: 'medal', tier: 'silver', criteria: { metric: 'wins', gte: 10 } },
  { key: 'wins-50', name: '50 Wins', description: 'Won 50 official matches.', icon: 'medal', tier: 'gold', criteria: { metric: 'wins', gte: 50 } },
  { key: 'wins-100', name: '100 Wins', description: 'Won 100 official matches.', icon: 'medal', tier: 'platinum', criteria: { metric: 'wins', gte: 100 } },
  { key: 'unbeaten', name: 'Unbeaten', description: 'Won 10 official matches in a row.', icon: 'shield', tier: 'gold', criteria: { metric: 'streak', gte: 10 } },
  { key: 'top-100', name: 'Top 100 Player', description: 'Reached the global top 100.', icon: 'trending-up', tier: 'silver', criteria: { metric: 'globalRank', lte: 100 } },
  { key: 'top-10', name: 'Top 10 Player', description: 'Reached the global top 10.', icon: 'star', tier: 'gold', criteria: { metric: 'globalRank', lte: 10 } },
  { key: 'rank-1', name: 'Rank Number 1', description: 'Reached #1 in a global ranking.', icon: 'crown', tier: 'diamond', criteria: { metric: 'globalRank', lte: 1 } },
];

export const AWARDS = [
  { key: 'player-of-the-match', name: 'Player of the Match', icon: 'star' },
  { key: 'player-of-the-tournament', name: 'Player of the Tournament', icon: 'trophy' },
  { key: 'mvp', name: 'Most Valuable Player', icon: 'gem' },
  { key: 'top-scorer', name: 'Top Scorer', icon: 'target', sport: 'football-7v7' },
  { key: 'best-goalkeeper', name: 'Best Goalkeeper', icon: 'hand', sport: 'football-11v11' },
  { key: 'best-defender', name: 'Best Defender', icon: 'shield', sport: 'football-11v11' },
  { key: 'best-young-player', name: 'Best Young Player', icon: 'sparkles' },
  { key: 'player-of-the-season', name: 'Player of the Season', icon: 'award' },
  { key: 'team-of-the-season', name: 'Team of the Season', icon: 'users', forTeams: true },
];

export const NEWS_CATEGORIES = [
  'Football', 'Padel', 'Volleyball', 'Billiards', 'Table Tennis', 'E-Sports', 'Tournament Announcements', 'Rivala Updates',
];

export const PRODUCT_CATEGORIES = [
  'Sports Clothing', 'Football Equipment', 'Padel Rackets', 'Sports Accessories', 'Billiards Equipment', 'Gaming Accessories', 'Rivala Merchandise',
];

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
