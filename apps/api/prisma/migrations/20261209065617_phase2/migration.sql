-- Phase 2: players, teams and rankings.
-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('AVATAR', 'COVER', 'TEAM_LOGO', 'TEAM_COVER');

-- AlterTable
ALTER TABLE "Ranking" ADD COLUMN     "established" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "scoreAgainst" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "scoreFor" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "position" DROP NOT NULL;

-- AlterTable
ALTER TABLE "TeamInvitation" ADD COLUMN     "createdById" UUID,
ADD COLUMN     "expiresAt" TIMESTAMP(3);
UPDATE "TeamInvitation" SET "expiresAt" = "createdAt" + INTERVAL '14 days';
ALTER TABLE "TeamInvitation" ALTER COLUMN "expiresAt" SET NOT NULL;

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "ownerUserId" UUID,
    "kind" "MediaKind" NOT NULL,
    "path" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_path_key" ON "MediaAsset"("path");

-- CreateIndex
CREATE INDEX "MediaAsset_ownerUserId_idx" ON "MediaAsset"("ownerUserId");

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A player is in a team at most once at a time.
CREATE UNIQUE INDEX "team_member_active_uq" ON "TeamMember"("teamId", "playerId") WHERE "leftAt" IS NULL;

-- No duplicate pending invitations or join requests between one team and one player.
CREATE UNIQUE INDEX "team_invitation_pending_uq" ON "TeamInvitation"("teamId", "playerId") WHERE "status" = 'PENDING';

-- Only one season can be ACTIVE.
CREATE UNIQUE INDEX "season_single_active_uq" ON "Season"("status") WHERE "status" = 'ACTIVE';

-- Existing rankings: established once out of provisional; provisional rows have no position.
UPDATE "Ranking" SET "established" = NOT "provisional";
UPDATE "Ranking" SET "position" = NULL, "previousPosition" = NULL WHERE "provisional";

-- Privacy keys renamed: { dateOfBirth, city } -> { showAge, showCity, showFollowers }.
UPDATE "UserProfile" SET "privacy" = jsonb_build_object(
  'showAge', COALESCE(("privacy"->>'dateOfBirth')::boolean, false),
  'showCity', COALESCE(("privacy"->>'city')::boolean, true),
  'showFollowers', true
);
