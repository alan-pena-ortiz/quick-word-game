# Quick Word Game server image. Platform-neutral: runs on Render, Fly.io or
# any container host. Build from the repository root:
#   docker build -f apps/server/Dockerfile -t qwg-server .

FROM node:22-alpine AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# pnpm version comes from "packageManager" in the root package.json.
RUN corepack enable
WORKDIR /repo

# Workspace manifests only, so dependency layers are cached across code changes.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
COPY packages/shared/package.json packages/shared/

# Build stage: full install for the server and its workspace deps, then bundle.
FROM manifests AS build
RUN pnpm install --frozen-lockfile --filter "@qwg/server..."
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN pnpm --filter @qwg/server build

# Runtime stage: production dependencies only (@qwg/shared is bundled into dist).
FROM manifests AS runtime
ENV NODE_ENV=production
ENV PORT=3001
RUN pnpm install --prod --frozen-lockfile --filter "@qwg/server" \
  && rm -rf /root/.cache /root/.local/share/pnpm
COPY --from=build /repo/apps/server/dist apps/server/dist
WORKDIR /repo/apps/server
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/index.js"]
