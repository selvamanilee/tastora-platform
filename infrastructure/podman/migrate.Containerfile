# Applies migrations and reference data, then exits. Build from the repository root:
#   podman build -f infrastructure/podman/migrate.Containerfile -t tastora-migrate .
# The full image, because Prisma's migration engine needs OpenSSL and slim leaves it out.
FROM docker.io/library/node:22-bookworm AS build
RUN npm install --global pnpm@10.28.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
RUN pnpm fetch
COPY infrastructure/database infrastructure/database
RUN pnpm install --offline --frozen-lockfile --filter @tastora/migrations
RUN pnpm --filter @tastora/migrations deploy --legacy --prod /out

FROM docker.io/library/node:22-bookworm
WORKDIR /app
COPY --from=build /out ./
USER node
CMD ["npm", "run", "--silent", "apply"]
