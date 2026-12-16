# syntax=docker/dockerfile:1.7
# Curbtally production image: the SvelteKit Node server plus the migration
# and demo-seed scripts. Postgres with PostGIS runs separately.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM deps AS build
COPY . .
ARG BUILD_NUMBER=local
ARG GIT_SHA=unknown
ARG BUILD_DATE
ENV BUILD_NUMBER=${BUILD_NUMBER} GIT_SHA=${GIT_SHA} BUILD_DATE=${BUILD_DATE}
RUN npx svelte-kit sync && npm run build && npm prune --omit=dev --ignore-scripts

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ARG VERSION=dev
ARG BUILD_NUMBER=local
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="Curbtally" \
      org.opencontainers.image.description="Volunteer parking counts that add up to a parking study." \
      org.opencontainers.image.source="https://github.com/lobojoel2003/Curbtally" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${GIT_SHA}" \
      io.curbtally.build-number="${BUILD_NUMBER}"
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    BODY_SIZE_LIMIT=6M
WORKDIR /app
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json LICENSE ./
COPY --chown=node:node db ./db
COPY --chown=node:node scripts/migrate.js scripts/seed-demo.js scripts/docker-entrypoint.sh ./scripts/
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["sh", "scripts/docker-entrypoint.sh"]
