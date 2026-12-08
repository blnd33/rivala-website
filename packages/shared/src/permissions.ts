/**
 * Permission keys are `module.action`. They are the single source of truth:
 * the API syncs them into the Permission table on boot and every admin route
 * declares one. The web only reads them to decide what to show.
 */
export const PERMISSIONS = [
  { key: 'admin.access', module: 'admin', description: 'Open the administration panel' },
  { key: 'users.read', module: 'users', description: 'View users and their details' },
  { key: 'users.manage_roles', module: 'users', description: 'Assign and remove user roles' },
  { key: 'users.suspend', module: 'users', description: 'Suspend and restore accounts' },
  { key: 'users.export', module: 'users', description: 'Export user lists' },
  { key: 'roles.manage', module: 'roles', description: 'Create, edit and delete roles and permissions' },
  { key: 'sports.write', module: 'sports', description: 'Create, edit, enable and disable sports' },
  { key: 'locations.write', module: 'locations', description: 'Manage countries and cities' },
  { key: 'settings.write', module: 'settings', description: 'Change platform settings and feature flags' },
  { key: 'audit.read', module: 'audit', description: 'View audit logs' },
  { key: 'players.write', module: 'players', description: 'Manage player records' },
  { key: 'teams.write', module: 'teams', description: 'Manage teams' },
  { key: 'teams.captain', module: 'teams', description: 'Manage own team as captain' },
  { key: 'rankings.write', module: 'rankings', description: 'Adjust rankings and ranking rules' },
  { key: 'seasons.write', module: 'seasons', description: 'Manage seasons' },
  { key: 'tournaments.write', module: 'tournaments', description: 'Manage all tournaments' },
  { key: 'tournaments.organize', module: 'tournaments', description: 'Manage own tournaments' },
  { key: 'matches.write', module: 'matches', description: 'Create and schedule matches' },
  { key: 'matches.score', module: 'matches', description: 'Update live scores of assigned matches' },
  { key: 'matches.approve', module: 'matches', description: 'Approve and correct match results' },
  { key: 'disputes.manage', module: 'disputes', description: 'Resolve match disputes' },
  { key: 'achievements.write', module: 'achievements', description: 'Manage achievements and awards' },
  { key: 'venues.write', module: 'venues', description: 'Manage all venues' },
  { key: 'venues.own', module: 'venues', description: 'Manage own venue profile' },
  { key: 'news.write', module: 'news', description: 'Create, edit and publish news' },
  { key: 'store.write', module: 'store', description: 'Manage products and categories' },
  { key: 'orders.manage', module: 'store', description: 'Manage store orders' },
  { key: 'notifications.send', module: 'notifications', description: 'Send platform notifications' },
  { key: 'sponsors.write', module: 'sponsors', description: 'Manage sponsors' },
  { key: 'reports.read', module: 'reports', description: 'View and export reports' },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]['key'];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key) as PermissionKey[];

export interface DefaultRole {
  key: string;
  name: string;
  description: string;
  permissions: PermissionKey[] | '*';
}

export const SUPER_ADMIN_ROLE = 'super_admin';

export const DEFAULT_ROLES: DefaultRole[] = [
  { key: SUPER_ADMIN_ROLE, name: 'Super Administrator', description: 'Full control of the platform', permissions: '*' },
  {
    key: 'admin',
    name: 'Administrator',
    description: 'Manages platform content and users',
    permissions: PERMISSION_KEYS.filter((k) => k !== 'roles.manage'),
  },
  {
    key: 'tournament_organizer',
    name: 'Tournament Organizer',
    description: 'Runs authorized tournaments',
    permissions: ['tournaments.organize', 'matches.write', 'matches.score'],
  },
  { key: 'venue_owner', name: 'Venue Owner', description: 'Manages own venue profile', permissions: ['venues.own'] },
  { key: 'referee', name: 'Referee', description: 'Scores assigned matches', permissions: ['matches.score'] },
  { key: 'team_captain', name: 'Team Captain', description: 'Manages own team', permissions: ['teams.captain'] },
  { key: 'player', name: 'Player', description: 'Registered competitor', permissions: [] },
  {
    key: 'news_editor',
    name: 'News Editor',
    description: 'Writes and publishes news',
    permissions: ['admin.access', 'news.write'],
  },
  {
    key: 'store_manager',
    name: 'Store Manager',
    description: 'Runs the store',
    permissions: ['admin.access', 'store.write', 'orders.manage'],
  },
  { key: 'visitor', name: 'Visitor', description: 'Unregistered browsing', permissions: [] },
];
