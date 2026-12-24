# Build from the repository root:
#   podman build -f infrastructure/podman/api.Containerfile --target runtime -t tastora-api .
# The full image, because Prisma's migration engine needs OpenSSL and slim leaves it out.
FROM docker.io/library/node:22-bookworm AS build
RUN npm install --global pnpm@10.28.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter api...
RUN pnpm --filter "api^..." build && pnpm --filter api generate && pnpm --filter api build
RUN pnpm --filter api deploy --legacy --prod /out

# Keeps the Prisma CLI, which the runtime image does not need.
FROM build AS migrate
WORKDIR /repo/apps/api
USER node
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node_modules/.bin/prisma db execute --file ../../infrastructure/database/seeds/cuisines.sql && node_modules/.bin/prisma db execute --file ../../infrastructure/database/seeds/places.sql && node dist/cli/setup-storage.js"]

FROM docker.io/library/node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]
