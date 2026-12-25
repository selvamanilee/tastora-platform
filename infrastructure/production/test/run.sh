#!/usr/bin/env bash
# Rehearses production on this machine: deploys, backs up, loses everything, restores, survives a
# broken version and goes back. Needs root and ports 80 and 443. Expects localhost/tastora-* images
# with the tag `one`. Never run it on the real server.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
[ -z "$(podman volume ls --quiet --filter name=tastora_)" ] ||
  { echo 'Tastora has data on this machine. This test would delete it.' >&2; exit 1; }

work=$(mktemp -d)
cp -R . "$work"
cd "$work"
clean_up() {
  podman ps --all --quiet --filter name=tastora_ | xargs --no-run-if-empty podman rm --force --time 1 >/dev/null
  podman volume ls --quiet --filter name=tastora_ | xargs --no-run-if-empty podman volume rm >/dev/null
}
trap 'clean_up; rm -rf "$work"' EXIT
step() { printf '\n### %s\n' "$*"; }
expect() { [ "$2" = "$3" ] || { echo "$1: expected '$2', got '$3'" >&2; exit 1; }; echo "ok: $1"; }

export COMPOSE_EXTRA=test/extra.yaml CURL_CA=$work/certificate.pem WAIT_TRIES=20
database=$(openssl rand -hex 16)
fill() { # file of name=value
  while IFS='=' read -r name value; do sed -i "s|^$name=.*|$name=$value|" .env; done
}
cp env.example .env
chmod 600 .env
fill <<EOF
API_DOMAIN=api.tastora.test
CUSTOMER_APP_URL=https://customer.tastora.test
PARTNER_APP_URL=https://partner.tastora.test
DELIVERY_APP_URL=https://delivery.tastora.test
ADMIN_APP_URL=https://admin.tastora.test
IMAGES=localhost/tastora
DATABASE_URL=postgresql://tastora:$database@postgres:5432/tastora
REDIS_PASSWORD=$(openssl rand -hex 16)
AUTH_SECRET=$(openssl rand -hex 32)
STORAGE_ENDPOINT=http://cloud:8333
STORAGE_BUCKET=tastora-files
STORAGE_ACCESS_KEY_ID=files
STORAGE_SECRET_ACCESS_KEY=files-secret
BACKUP_ENDPOINT=http://vault:8333
BACKUP_BUCKET=tastora-backups
BACKUP_ACCESS_KEY_ID=vault
BACKUP_SECRET_ACCESS_KEY=vault-secret
BACKUP_PASSWORD=$(openssl rand -hex 32)
SMS_PROVIDER=disabled
EMAIL_PROVIDER=disabled
WEB_PUSH_CONTACT=
EOF
printf 'POSTGRES_PASSWORD=%s\nLOG_DRIVER=k8s-file\n' "$database" >> .env

step 'A certificate of our own instead of one from a real authority'
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=api.tastora.test \
  -addext subjectAltName=DNS:api.tastora.test -keyout key.pem -out certificate.pem 2>/dev/null
podman volume create tastora_certificates >/dev/null
live=$(podman volume inspect tastora_certificates --format '{{.Mountpoint}}')/live/api.tastora.test
mkdir -p "$live"
cp certificate.pem "$live/fullchain.pem"
cp key.pem "$live/privkey.pem"

rclone() { # storage command…
  podman run --rm --network tastora_default --entrypoint rclone \
    --env RCLONE_S3_PROVIDER=Other --env "RCLONE_S3_ENDPOINT=http://$1:8333" --env RCLONE_LOG_LEVEL=ERROR \
    --env "RCLONE_S3_ACCESS_KEY_ID=$1" --env "RCLONE_S3_SECRET_ACCESS_KEY=$1-secret" localhost/tastora-backup:one "${@:2}"
}
sql() { podman exec tastora_postgres_1 psql --username tastora --tuples-only --no-align --command "$1" tastora; }
version() { cat state/current; }

step 'First deployment'
TAG=one ./tastora compose up -d cloud vault
sleep 5
rclone vault mkdir :s3:tastora-backups
./tastora deploy one
expect 'version' one "$(version)"

# As after a renewal. Fails where processes may not signal each other.
podman exec tastora_nginx_1 nginx -s reload
echo 'ok: Nginx can load a new certificate'

step 'Backup'
sql "INSERT INTO cuisines (id, name, slug, updated_at) VALUES (gen_random_uuid(), 'Kept', 'kept', now())"
expect 'one more cuisine' 1 "$(sql "SELECT count(*) FROM cuisines WHERE slug = 'kept'")"
podman exec tastora_cloud_1 sh -c 'echo scan > /tmp/scan.pdf'
podman cp tastora_cloud_1:/tmp/scan.pdf scan.pdf
podman run --rm --network tastora_default --volume "$work/scan.pdf:/scan.pdf:ro" --entrypoint rclone \
  --env RCLONE_S3_PROVIDER=Other --env RCLONE_S3_ENDPOINT=http://cloud:8333 --env RCLONE_S3_ACCESS_KEY_ID=files \
  --env RCLONE_S3_SECRET_ACCESS_KEY=files-secret localhost/tastora-backup:one copyto /scan.pdf :s3:tastora-files/documents/scan.pdf
./tastora backup
./tastora restore check
if podman exec tastora_vault_1 grep -rqaE 'TABLE DATA|^scan$' /data; then echo 'The backup is not encrypted' >&2; exit 1; fi
echo 'ok: encrypted'

step 'Everything is lost except the backups, the settings and the certificate'
podman ps --all --format '{{.Names}}' --filter name=tastora_ | grep -v vault | xargs podman rm --force --time 1 >/dev/null
podman volume ls --quiet --filter name=tastora_ | grep -v -e vault -e certificates | xargs podman volume rm >/dev/null
rm -rf state

step 'Restore'
export TAG=one
./tastora compose up -d cloud
sleep 5
name=$(./tastora restore list | awk '{ print $4 }' | sort | tail -n 1)
./tastora restore database "$name"
./tastora restore files
unset TAG
./tastora deploy one
expect 'the cuisine is back' 1 "$(sql "SELECT count(*) FROM cuisines WHERE slug = 'kept'")"
expect 'the setting of the database is back' '{jit=off}' "$(sql 'SELECT setconfig FROM pg_db_role_setting')"
./tastora backup | tee backup.log
grep -q '"Saved' backup.log && echo 'ok: the files are back'

step 'A version that does not start'
for image in worker migrate backup; do podman tag "localhost/tastora-$image:one" "localhost/tastora-$image:broken"; done
printf 'FROM localhost/tastora-api:one\nCMD ["false"]\n' | podman build --quiet --tag localhost/tastora-api:broken - >/dev/null
if WAIT_TRIES=4 ./tastora deploy broken; then echo 'It should have failed' >&2; exit 1; fi
expect 'the old version runs' one "$(version)"

step 'A new version, and back'
for image in api worker migrate backup; do podman tag "localhost/tastora-$image:one" "localhost/tastora-$image:two"; done
./tastora deploy two
expect 'version' two "$(version)"
./tastora rollback
expect 'version' one "$(version)"
printf '\nEverything passed.\n'
