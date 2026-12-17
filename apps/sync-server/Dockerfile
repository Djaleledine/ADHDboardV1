FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/sync/package.json packages/sync/tsconfig.json ./packages/sync/
COPY apps/sync-server/package.json apps/sync-server/tsconfig.json ./apps/sync-server/

RUN pnpm install --no-frozen-lockfile --filter @velocanvas/sync-server...

COPY packages/sync/src ./packages/sync/src
COPY apps/sync-server/src ./apps/sync-server/src

RUN pnpm --filter @velocanvas/sync build && pnpm --filter @velocanvas/sync-server build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=10000
ENV DATA_DIR=/data

RUN mkdir -p /data && chown -R node:node /data
USER node

# Copy root pnpm store + workspace package node_modules symlinks (ws, yjs, @velocanvas/sync)
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/sync/package.json ./packages/sync/package.json
COPY --from=builder /app/packages/sync/node_modules ./packages/sync/node_modules
COPY --from=builder /app/packages/sync/dist ./packages/sync/dist
COPY --from=builder /app/apps/sync-server/package.json ./apps/sync-server/package.json
COPY --from=builder /app/apps/sync-server/node_modules ./apps/sync-server/node_modules
COPY --from=builder /app/apps/sync-server/dist ./apps/sync-server/dist

EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:${PORT:-10000}/health || exit 1

CMD ["node", "apps/sync-server/dist/index.js"]
