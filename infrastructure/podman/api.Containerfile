# Build from the repository root:
#   podman build -f infrastructure/podman/api.Containerfile -t tastora-api .
FROM docker.io/library/node:22-bookworm-slim AS build
RUN npm install --global pnpm@10.28.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter api...
RUN pnpm --filter "api^..." build && pnpm --filter api generate && pnpm --filter api build
RUN pnpm --filter api deploy --legacy --prod /out

FROM docker.io/library/node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]
