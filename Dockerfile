# Opsonin sentinel + release services (same image; ROLE=sentinel | release).
# Build context: repository root.  Secrets are Railway variables at runtime, never baked in.
FROM node:24-slim

WORKDIR /app
RUN npm install -g pnpm@12.18.0

# Workspace manifests first (layer cache). Every workspace project's package.json must be present
# for a frozen-lockfile install.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/sim/package.json packages/sim/
COPY packages/envelope/package.json packages/envelope/
COPY packages/sentinel/package.json packages/sentinel/
COPY scripts/package.json scripts/
RUN pnpm install --frozen-lockfile --filter "@opsonin/sentinel..."

COPY packages/sim packages/sim
COPY packages/sentinel packages/sentinel

ENV NODE_ENV=production
USER node
WORKDIR /app/packages/sentinel
CMD ["./node_modules/.bin/tsx", "src/server/main.ts"]
