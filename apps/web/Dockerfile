# Opsonin web (static SPA). Build context: repository root.
FROM node:24-slim AS build
WORKDIR /app
RUN npm install -g pnpm@12.18.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/sim/package.json packages/sim/
COPY packages/envelope/package.json packages/envelope/
COPY packages/sentinel/package.json packages/sentinel/
COPY scripts/package.json scripts/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter "@opsonin/web..."
COPY packages/sim packages/sim
COPY packages/sentinel packages/sentinel
COPY apps/web apps/web
RUN pnpm --filter @opsonin/web build

FROM node:24-slim
WORKDIR /srv
COPY --from=build /app/apps/web/dist ./dist
COPY apps/web/server.mjs ./server.mjs
ENV NODE_ENV=production
USER node
CMD ["node", "server.mjs"]
