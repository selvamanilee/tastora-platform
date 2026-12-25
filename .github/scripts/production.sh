#!/usr/bin/env bash
# Checks the files in infrastructure/production, builds the images and rehearses production with them.
set -euo pipefail
sudo env PIPX_HOME=/opt/pipx PIPX_BIN_DIR=/usr/local/bin pipx install podman-compose==1.6.0
cd infrastructure/production
shellcheck --external-sources --source-path backup tastora backup/*.sh ./*/start.sh nginx/reload.sh test/run.sh ../../.github/scripts/*.sh
podman run --rm --entrypoint promtool --volume "$PWD/prometheus:/p:ro" --workdir /p \
  docker.io/prom/prometheus:v3.5.0 test rules alerts.test.yml
cd ../..
for image in api worker migrate backup; do
  sudo podman build --quiet --tag "localhost/tastora-$image:one" --file "infrastructure/podman/$image.Containerfile" . &
done
for _ in 1 2 3 4; do wait -n; done
sudo infrastructure/production/test/run.sh
