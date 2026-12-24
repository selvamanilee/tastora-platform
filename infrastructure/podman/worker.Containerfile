# Build from the repository root:
#   podman build -f infrastructure/podman/worker.Containerfile -t tastora-worker .
FROM docker.io/library/node:22-bookworm-slim AS build
RUN npm install --global pnpm@10.28.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter worker...
RUN pnpm --filter "worker^..." build && pnpm --filter worker build
RUN pnpm --filter worker deploy --legacy --prod /out

FROM docker.io/library/node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER node
CMD ["node", "dist/main.js"]
