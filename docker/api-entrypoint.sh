#!/bin/sh
# Applies pending database migrations, then starts the API (or whatever command was given,
# e.g. `npm run admin:create`). Set SKIP_MIGRATIONS=1 to start without migrating.
set -e

if [ "${SKIP_MIGRATIONS:-0}" != "1" ]; then
  echo "Applying database migrations…"
  npx prisma migrate deploy
fi

exec "$@"
