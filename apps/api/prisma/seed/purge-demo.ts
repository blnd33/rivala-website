/** Removes every row created by the demo seed. Production data (isDemo = false) is untouched. */
import { prisma } from '../../src/db';

async function main() {
  const counts = await prisma.$transaction(async (tx) => {
    const homepage = await tx.platformSetting.findUnique({ where: { key: 'homepage' } });
    const demoPlayerIds = new Set((await tx.player.findMany({ where: { isDemo: true }, select: { id: true } })).map((p) => p.id));
    const featured = (homepage?.value as { featuredPlayerId?: string } | null)?.featuredPlayerId;
    if (homepage && featured && demoPlayerIds.has(featured)) await tx.platformSetting.delete({ where: { key: 'homepage' } });

    const matches = await tx.match.deleteMany({ where: { isDemo: true } });
    const tournaments = await tx.tournament.deleteMany({ where: { isDemo: true } });
    const news = await tx.newsArticle.deleteMany({ where: { isDemo: true } });
    const teams = await tx.team.deleteMany({ where: { isDemo: true } });
    const players = await tx.player.deleteMany({ where: { isDemo: true } });
    const users = await tx.user.deleteMany({ where: { isDemo: true } });
    const venues = await tx.venue.deleteMany({ where: { isDemo: true } });
    const sponsors = await tx.sponsor.deleteMany({ where: { isDemo: true } });
    // The demo seed creates last year's season to show carryover; drop it again once it is empty.
    const active = await tx.season.findFirst({ where: { status: 'ACTIVE' } });
    if (active) {
      const slug = `season-${active.startsAt.getUTCFullYear() - 1}`;
      await tx.season.deleteMany({ where: { slug, rankings: { none: {} }, matches: { none: {} }, rankingHistory: { none: {} } } });
    }
    return { matches: matches.count, tournaments: tournaments.count, news: news.count, teams: teams.count, players: players.count, users: users.count, venues: venues.count, sponsors: sponsors.count };
  });
  console.log('Removed demo data:', counts);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
