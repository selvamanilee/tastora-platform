#!/usr/bin/env bash
# Builds the API of the test site at Vercel, after bringing its database up to date.
# Production uses the images and `infrastructure/production/tastora` instead.
set -euo pipefail
cd "$(dirname "$0")/../.."
pnpm turbo run build --filter=api

# Only where the test site's settings are present, so a build elsewhere changes no database.
if [[ -n ${DEMO_PASSWORD:-} ]]; then
  # Migrations take a lock that a pooled connection cannot hold.
  export DATABASE_URL=${DATABASE_URL_UNPOOLED:-$DATABASE_URL}
  pnpm --filter @tastora/migrations run apply
  pnpm --filter api run demo:seed

  export STORAGE_ENDPOINT=${STORAGE_ENDPOINT:-${AWS_ENDPOINT_URL_S3:-}}
  export STORAGE_REGION=${STORAGE_REGION:-${AWS_REGION:-}}
  export STORAGE_ACCESS_KEY_ID=${STORAGE_ACCESS_KEY_ID:-${AWS_ACCESS_KEY_ID:-}}
  export STORAGE_SECRET_ACCESS_KEY=${STORAGE_SECRET_ACCESS_KEY:-${AWS_SECRET_ACCESS_KEY:-}}
  # Everything but photos and documents works without it.
  pnpm --filter api run storage:setup || echo 'File storage is not ready: uploads will fail.'
fi
