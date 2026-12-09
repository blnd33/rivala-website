# RIVALA API image. Build from the repository root:
#   docker build -f docker/api.Dockerfile -t rivala-api .
FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false

# ── Dependencies: only the API workspace and the shared package it uses ──
FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @rivala/api

# ── Build: generate the Prisma client and typecheck ──
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @rivala/api

# ── Runtime ──
FROM base AS runtime
ENV NODE_ENV=production PORT=4000 HOST=0.0.0.0 MEDIA_DIR=/var/lib/rivala/media
COPY --from=build --chown=node:node /app /app
# Uploaded images. A new named volume copies this folder's owner, so the API can write to it.
RUN mkdir -p /var/lib/rivala/media && chown node:node /var/lib/rivala/media
COPY --chmod=755 docker/api-entrypoint.sh /usr/local/bin/api-entrypoint
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["api-entrypoint"]
CMD ["node", "--import", "tsx", "src/server.ts"]
