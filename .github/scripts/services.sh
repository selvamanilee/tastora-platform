#!/usr/bin/env bash
# Starts PostgreSQL, Redis and storage as on a developer's machine, and fills the database.
set -euo pipefail
PIPX_BIN_DIR=$HOME/.local/bin pipx install podman-compose==1.6.0
# With the four settings of the fake Razorpay switched on.
sed 's/^# *\(RAZORPAY_[A-Z_]*=.\)/\1/' .env.example > .env
{
  pnpm push:keys
  echo WEB_PUSH_CONTACT=mailto:ci@example.com
} >> .env
pnpm services:up
for _ in $(seq 60); do
  if podman exec tastora_postgres_1 pg_isready --quiet --host 127.0.0.1 && curl --silent --output /dev/null localhost:8333; then
    break
  fi
  sleep 1
done
pnpm turbo run build --filter=api
pnpm db:migrate
pnpm db:seed
pnpm storage:setup
