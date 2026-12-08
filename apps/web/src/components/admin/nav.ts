import type { LucideIcon } from 'lucide-react';
import { Building2, Flag, Gauge, Globe2, ScrollText, Settings, Shield, ToggleRight, Trophy, Users } from 'lucide-react';

export type AdminNavItem = { href: string; label: string; icon: LucideIcon; permission: string };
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

export function visibleNav(permissions: string[]) {
  const has = (p: string) => permissions.includes(p);
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => has(i.permission)) })).filter((g) => g.items.length > 0);
}
