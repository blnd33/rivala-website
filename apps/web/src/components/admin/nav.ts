import type { LucideIcon } from 'lucide-react';
import { Building2, CalendarRange, Flag, Gauge, Globe2, ListOrdered, ScrollText, Settings, Shield, Shirt, ToggleRight, Trophy, UserRound, Users } from 'lucide-react';

/** `flag`: the module switch that must be on, the same rule as the public navigation. */
export type AdminNavItem = { href: string; label: string; icon: LucideIcon; permission: string; flag?: string };
export type AdminNavGroup = { label: string; items: AdminNavItem[] };

/** Every admin screen and the permission that unlocks it. The API enforces the same keys. */
export const ADMIN_NAV: AdminNavGroup[] = [
  { label: 'Overview', items: [{ href: '/admin', label: 'Dashboard', icon: Gauge, permission: 'admin.access' }] },
  {
    label: 'People',
    items: [
      { href: '/admin/users', label: 'Users', icon: Users, permission: 'users.read' },
      { href: '/admin/roles', label: 'Roles & permissions', icon: Shield, permission: 'roles.manage' },
    ],
  },
  {
    label: 'Competition',
    items: [
      { href: '/admin/players', label: 'Players', icon: UserRound, permission: 'players.write', flag: 'module.players' },
      { href: '/admin/teams', label: 'Teams', icon: Shirt, permission: 'teams.write', flag: 'module.teams' },
      { href: '/admin/seasons', label: 'Seasons', icon: CalendarRange, permission: 'seasons.write', flag: 'module.rankings' },
      { href: '/admin/rankings', label: 'Rankings', icon: ListOrdered, permission: 'rankings.write', flag: 'module.rankings' },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { href: '/admin/sports', label: 'Sports', icon: Trophy, permission: 'sports.write' },
      { href: '/admin/countries', label: 'Countries', icon: Globe2, permission: 'locations.write' },
      { href: '/admin/cities', label: 'Cities', icon: Building2, permission: 'locations.write' },
    ],
  },
  {
    label: 'Platform',
    items: [
      { href: '/admin/settings', label: 'Settings', icon: Settings, permission: 'settings.write' },
      { href: '/admin/feature-flags', label: 'Feature flags', icon: ToggleRight, permission: 'settings.write' },
      { href: '/admin/audit-logs', label: 'Audit logs', icon: ScrollText, permission: 'audit.read' },
    ],
  },
];

export const FlagIcon = Flag;

export function visibleNav(permissions: string[], flags: Record<string, boolean> = {}) {
  const has = (p: string) => permissions.includes(p);
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => has(i.permission) && (!i.flag || flags[i.flag])) })).filter((g) => g.items.length > 0);
}
