#!/usr/bin/env bash
# Starts what the browser tests need, in the background. Logs go to `logs`.
set -euo pipefail
mkdir -p logs
for app in @tastora/fake-razorpay api worker customer-web restaurant-web delivery-web admin-web; do
  nohup pnpm --filter "$app" start > "logs/${app##*/}.log" 2>&1 &
done
for url in localhost:3001/api/v1/health/ready localhost:300{0,2,3,4}; do
  curl --silent --show-error --fail --output /dev/null --retry 30 --retry-delay 1 --retry-all-errors "$url"
done
