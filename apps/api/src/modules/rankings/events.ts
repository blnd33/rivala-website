import { prisma } from '../../db';
import { hub } from '../realtime/hub';
import { announce, notify, type NewNotification } from '../notifications/service';
import { invalidateHomeCache } from '../home/service';
import type { EngineOutcome, RankingChange } from './engine';

/** The users to tell about a subject's ranking: the player, or a team's captain. */
async function recipients(change: RankingChange): Promise<string[]> {
  if (change.subject.kind === 'player') {
    const p = await prisma.player.findUnique({ where: { id: change.subject.id }, select: { userId: true } });
    return p?.userId ? [p.userId] : [];
  }
  const captains = await prisma.teamMember.findMany({
    where: { teamId: change.subject.id, leftAt: null, role: 'CAPTAIN' },
    select: { player: { select: { userId: true } } },
  });
  return captains.map((c) => c.player.userId).filter((id): id is string => Boolean(id));
}

/** Notifications earned by a change: reaching #1, entering the top 10, or an admin adjustment. */
export function milestoneFor(change: RankingChange, adjusted: boolean): NewNotification['type'] | null {
  if (adjusted) return 'ranking.adjusted';
  const after = change.positionAfter;
  const before = change.positionBefore;
  if (after === 1 && before !== 1) return 'ranking.first';
  if (after !== null && after <= 10 && (before === null || before > 10)) return 'ranking.top10';
  return null;
}

/**
 * Runs after the engine's transaction commits: pushes live updates to open ranking and home
 * pages, drops the homepage cache and sends milestone notifications. Never call it inside the
 * transaction: a rollback would leave pages showing changes that did not happen.
 */
export async function publishRankingChanges(outcome: EngineOutcome, opts: { adjusted?: { reason: string } } = {}) {
  if (!outcome.applied || !outcome.changes.length) return;
  const sport = await prisma.sport.findUnique({ where: { id: outcome.sportId }, select: { slug: true, name: true } });
  if (!sport) return;
  invalidateHomeCache();
  hub.publish(`ranking:${sport.slug}`, { kind: 'ranking', sport: sport.slug, seasonId: outcome.seasonId });
  hub.publish('home:main', { kind: 'ranking', sport: sport.slug });

  const told = new Set<string>();
  for (const change of outcome.changes) {
    const type = milestoneFor(change, Boolean(opts.adjusted));
    if (!type) continue;
    const position = change.positionAfter ?? 0;
    const delta = Math.round(change.pointsAfter - change.pointsBefore);
    const text: Record<string, { title: string; body: string }> = {
      'ranking.first': { title: `You are #1 in ${sport.name}`, body: `You reached the top of the ${sport.name} rankings.` },
      'ranking.top10': { title: `Top 10 in ${sport.name}`, body: `You are now #${position} in ${sport.name}.` },
      'ranking.adjusted': {
        title: `${sport.name} ranking adjusted`,
        body: `An administrator changed your points by ${delta > 0 ? '+' : ''}${delta}: ${opts.adjusted?.reason ?? ''}`,
      },
    };
    for (const userId of await recipients(change)) {
      await notify(prisma, userId, {
        type,
        ...text[type],
        link: `/rankings?sport=${sport.slug}`,
        data: { sport: sport.name, position, delta, reason: opts.adjusted?.reason ?? '' },
      });
      told.add(userId);
    }
  }
  await Promise.all([...told].map((id) => announce(id)));
}
