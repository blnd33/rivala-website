import type { AuthUser } from '../../plugins/auth';

/** Channels are `<kind>:<id>`, e.g. `match:3f2a…` or `user:<userId>`. */
export const CHANNEL_PATTERN = /^([a-z]+):([\w-]{1,64})$/;

/** Anyone, signed in or not, may follow these: they carry what public pages already show. */
export const PUBLIC_CHANNEL_KINDS = new Set(['match', 'tournament', 'ranking', 'home']);

export type ChannelDecision = { ok: true } | { ok: false; code: 'INVALID_CHANNEL' | 'UNAUTHENTICATED' | 'FORBIDDEN' };

/**
 * Who may subscribe to what:
 * - public kinds: everyone;
 * - `user:<id>`: only that signed-in user (their own notifications, results to confirm…);
 * - `admin:<topic>`: signed-in users with `admin.access`;
 * - anything else is refused, so a new kind must be added here deliberately.
 */
export function canSubscribe(channel: string, user: Pick<AuthUser, 'id' | 'permissions'> | null): ChannelDecision {
  const match = CHANNEL_PATTERN.exec(channel);
  if (!match) return { ok: false, code: 'INVALID_CHANNEL' };
  const [, kind, id] = match;
  if (PUBLIC_CHANNEL_KINDS.has(kind)) return { ok: true };
  if (kind === 'user') {
    if (!user) return { ok: false, code: 'UNAUTHENTICATED' };
    return user.id === id ? { ok: true } : { ok: false, code: 'FORBIDDEN' };
  }
  if (kind === 'admin') {
    if (!user) return { ok: false, code: 'UNAUTHENTICATED' };
    return user.permissions.has('admin.access') ? { ok: true } : { ok: false, code: 'FORBIDDEN' };
  }
  return { ok: false, code: 'INVALID_CHANNEL' };
}
