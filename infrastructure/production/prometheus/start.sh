#!/bin/sh
# Prometheus reads no environment variables, so write them into its files.
set -eu
sed "s/API_DOMAIN/$API_DOMAIN/" /etc/prometheus/prometheus.yml > /tmp/prometheus.yml
{
  printf '[{"targets":["https://%s/api/v1/health/ready"' "$API_DOMAIN"
  for app in $(echo "$APPS" | tr , ' '); do printf ',"%s"' "$app"; done
  printf ']}]'
} > /tmp/sites.json
exec prometheus --config.file=/tmp/prometheus.yml --storage.tsdb.path=/prometheus \
  --storage.tsdb.retention.time=30d
