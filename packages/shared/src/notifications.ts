/**
 * Every notification type. The website translates each under `notifications.types.<type>`
 * (title and body), filled from the notification's `data`.
 */
export const NOTIFICATION_TYPES = [
  'account.welcome',
  'account.password_changed',
  'account.roles_changed',
  'account.restored',
  'ranking.top10',
  'ranking.first',
  'ranking.adjusted',
  'team.invited',
  'team.requested',
  'team.accepted',
  'team.rejected',
  'team.removed',
  'team.captaincy',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
