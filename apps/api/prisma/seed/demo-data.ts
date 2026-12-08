/** Fictional demonstration content. Every row created from this file is flagged isDemo. */
import { img } from './catalog';

const face = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=480&h=480&crop=faces&q=80`;

/** Portraits paired with names. The remaining demo players use initials avatars. */
export const PORTRAITS: { first: string; last: string; photo: string }[] = [
  { first: 'Aram', last: 'Kareem', photo: face('1500648767791-00dcc994a43e') },
  { first: 'Rebin', last: 'Aziz', photo: face('1507003211169-0a1dd7228f2d') },
  { first: 'Hawre', last: 'Salih', photo: face('1506794778202-cad84cf45f1d') },
  { first: 'Lana', last: 'Rashid', photo: face('1438761681033-6461ffad8d80') },
  { first: 'Rojin', last: 'Hamid', photo: face('1544005313-94ddf0286df2') },
  { first: 'Shilan', last: 'Qadir', photo: face('1534528741775-53994a69daeb') },
  { first: 'Karwan', last: 'Jamal', photo: face('1531427186611-ecfd6d936c79') },
  { first: 'Avin', last: 'Sabir', photo: face('1517841905240-472988babdf9') },
  { first: 'Diyar', last: 'Mahmoud', photo: face('1539571696357-5a69c17a67c6') },
  { first: 'Zana', last: 'Ismail', photo: face('1527980965255-d3b416303d12') },
  { first: 'Sherwan', last: 'Taha', photo: face('1463453091185-61582044d556') },
  { first: 'Goran', last: 'Rasul', photo: face('1472099645785-5658abf4ff4e') },
  { first: 'Bryar', last: 'Khalil', photo: face('1519085360753-af0119f7cbe7') },
  { first: 'Shvan', last: 'Omar', photo: face('1570295999919-56ceb5ecca61') },
  { first: 'Helin', last: 'Faraj', photo: face('1494790108377-be9c29b29330') },
  { first: 'Kawa', last: 'Latif', photo: face('1552058544-f2b08422138a') },
  { first: 'Rawand', last: 'Nouri', photo: face('1564564321837-a57b7070ac4f') },
  { first: 'Soran', last: 'Anwar', photo: face('1557862921-37829c790f19') },
  { first: 'Ronak', last: 'Sharif', photo: face('1520813792240-56fc4a3765a7') },
  { first: 'Dilshad', last: 'Hassan', photo: face('1492562080023-ab3db95bfbce') },
];

export const EXTRA_NAMES: [string, string][] = [
  ['Azad', 'Mustafa'], ['Baran', 'Ahmed'], ['Hemin', 'Ali'], ['Rekan', 'Yousif'], ['Shaho', 'Ibrahim'],
  ['Saman', 'Hussein'], ['Peshawa', 'Kareem'], ['Sardar', 'Salih'], ['Bakhtiyar', 'Aziz'], ['Dana', 'Rashid'],
  ['Rebaz', 'Qadir'], ['Ari', 'Hamid'], ['Alan', 'Jamal'], ['Darbaz', 'Sabir'], ['Hardi', 'Taha'],
  ['Lawin', 'Rasul'], ['Mahdi', 'Khalil'], ['Nawzad', 'Omar'], ['Dilan', 'Faraj'], ['Hana', 'Latif'],
  ['Naz', 'Nouri'], ['Zhino', 'Anwar'], ['Sozan', 'Sharif'], ['Berivan', 'Hassan'], ['Omar', 'Mustafa'],
  ['Yousif', 'Ahmed'], ['Ali', 'Ismail'], ['Mustafa', 'Mahmoud'], ['Ibrahim', 'Aziz'], ['Hussein', 'Salih'],
];

/** How many demo players compete in each individual sport (players can play two). */
export const INDIVIDUAL_POOLS: Record<string, number> = {
  padel: 12,
  'table-tennis': 10,
  snooker: 8,
  '9-ball': 8,
  '10-ball': 6,
  'e-sports': 10,
};

export const TEAMS = [
  { name: 'Duhok Lions', sport: 'football-7v7', city: 'duhok', logo: null },
  { name: 'Zakho Eagles', sport: 'football-7v7', city: 'zakho', logo: null },
  { name: 'Erbil Citadel FC', sport: 'football-7v7', city: 'erbil', logo: null },
  { name: 'Sulaymaniyah Stars', sport: 'football-11v11', city: 'sulaymaniyah', logo: null },
  { name: 'Halabja United', sport: 'football-11v11', city: 'halabja', logo: null },
  { name: 'Gara Mountain FC', sport: 'football-11v11', city: 'duhok', logo: null },
  { name: 'Khabur Spikers', sport: 'volleyball', city: 'zakho', logo: null },
  { name: 'Erbil Blockers', sport: 'volleyball', city: 'erbil', logo: null },
  { name: 'Nawroz Esports', sport: 'e-sports', city: 'sulaymaniyah', logo: null },
  { name: 'Zagros Gaming', sport: 'e-sports', city: 'duhok', logo: null },
];

export const VENUES = [
  {
    name: 'Duhok Padel Club', city: 'duhok', sports: ['padel'], verified: true,
    cover: img('1612534847738-b3af9bc31f0c'), address: 'Nakhoshkhana Road, Duhok', lat: 36.8669, lng: 42.9503,
    phone: '+964 750 000 1101', hours: { 'sat-thu': '08:00-24:00', fri: '14:00-24:00' },
  },
  {
    name: 'Zakho Arena', city: 'zakho', sports: ['football-7v7', 'volleyball'], verified: true,
    cover: img('1574629810360-7efbbe195018'), address: 'Delal Bridge District, Zakho', lat: 37.1436, lng: 42.6819,
    phone: '+964 750 000 1102', hours: { daily: '10:00-02:00' },
  },
  {
    name: 'Erbil Cue Lounge', city: 'erbil', sports: ['snooker', '9-ball', '10-ball'], verified: true,
    cover: img('1763830915739-b560abcd5fd4'), address: '100m Street, Erbil', lat: 36.1911, lng: 44.0092,
    phone: '+964 750 000 1103', hours: { daily: '12:00-02:00' },
  },
  {
    name: 'Sulaymaniyah Sports City', city: 'sulaymaniyah', sports: ['football-11v11', 'volleyball', 'table-tennis'], verified: true,
    cover: img('1522778119026-d647f0596c20'), address: 'Salim Street, Sulaymaniyah', lat: 35.5613, lng: 45.4306,
    phone: '+964 770 000 1104', hours: { daily: '07:00-23:00' },
  },
  {
    name: 'Halabja Game Hub', city: 'halabja', sports: ['e-sports', 'table-tennis'], verified: false,
    cover: img('1511512578047-dfb367046420'), address: 'Main Bazaar, Halabja', lat: 35.1779, lng: 45.986,
    phone: '+964 770 000 1105', hours: { daily: '14:00-01:00' },
  },
];

export const NEWS = [
  {
    title: 'Duhok Padel Championship opens registration',
    category: 'Tournament Announcements',
    cover: img('1658723826297-fe4d1b1e6600'),
    excerpt: 'Thirty-two pairs, three days on the glass courts at Duhok Padel Club, and ranking points for every round won.',
    body: 'Registration for the Duhok Padel Championship is now open on RIVALA. The tournament runs as a 32-pair single-elimination draw at Duhok Padel Club, with group-stage seeding decided by current Elo ratings.\n\nEvery approved match feeds straight into the padel rankings, so this is the biggest chance this season to climb the table. Pairs can register together, or a player can enter alone and be matched with a partner of a similar level.',
  },
  {
    title: 'Zakho Eagles stay unbeaten in the 7-a-side Cup',
    category: 'Football',
    cover: img('1517466787929-bc90951d0974'),
    excerpt: 'A late winner under the Zakho Arena lights keeps the Eagles top of their group with one round to play.',
    body: 'Zakho Eagles kept their perfect record in the Zakho 7-a-side Cup with a narrow win over Erbil Citadel FC. The decisive goal came in the final minutes after a quick counter-attack down the left.\n\nThe result leaves the Eagles needing a single point from their last group game to reach the knockout rounds.',
  },
  {
    title: 'Erbil Cue Masters: the season\'s biggest snooker event',
    category: 'Billiards',
    cover: img('1760903192559-17dc111d31e3'),
    excerpt: 'Best-of-seven frames, a high-break prize and ranking points for the top eight.',
    body: 'Erbil Cue Lounge hosts the Erbil Cue Masters next month. The event runs best-of-seven frames through to a best-of-eleven final, with a separate prize for the highest break of the tournament.\n\nThe top eight finishers earn ranking points, and the champion earns the Tournament Champion achievement on their RIVALA profile.',
  },
  {
    title: 'How RIVALA rankings work',
    category: 'Rivala Updates',
    cover: img('1504450758481-7338eba7524a'),
    excerpt: 'Different sports, different formulas: Elo for racket and cue sports, season points for team sports.',
    body: 'Every sport on RIVALA has its own ranking method. Padel, table tennis and the cue sports use Elo ratings that reward beating stronger opponents. Team sports use season points: three for a win and one for a draw.\n\nOnly approved competitive matches count. Each ranking change is recorded with its reason, and new players stay provisional until they have played enough matches to be ranked fairly.',
  },
  {
    title: 'Kurdistan E-Sports Open heads to Halabja',
    category: 'E-Sports',
    cover: img('1542751371-adc38448a05e'),
    excerpt: 'Sixty-four players, two-legged ties and a live-streamed final.',
    body: 'The Kurdistan E-Sports Open returns with a 64-player bracket. Every tie is played over two legs on console, and the final will be played on stage at Halabja Game Hub.\n\nRegistration is open to all RIVALA players with a verified gamer tag.',
  },
  {
    title: 'Volleyball league wraps up with a five-set final',
    category: 'Volleyball',
    cover: img('1592656094267-764a45160876'),
    excerpt: 'Khabur Spikers take the Sulaymaniyah Volleyball League title 15-13 in the deciding set.',
    body: 'The Sulaymaniyah Volleyball League ended with one of the best matches of the season. Khabur Spikers came back from two sets down to beat Erbil Blockers 3-2, taking the final set 15-13.\n\nBoth teams earned season points toward the volleyball team rankings, and the Spikers collected the Tournament Champion achievement.',
  },
];

export const HERO_BANNERS = [
  { imageUrl: img('1522778119026-d647f0596c20', 2000), alt: 'Floodlit football stadium at night' },
  { imageUrl: img('1770230901556-4e1c0bacfb09', 2000), alt: 'Two players on a blue padel court' },
  { imageUrl: img('1504450758481-7338eba7524a', 2000), alt: 'E-sports arena with a packed crowd' },
];
