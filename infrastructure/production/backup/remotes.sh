# shellcheck shell=bash
# Describes where files live and where backups go, for rclone. Read by the other two scripts.
remote() { # name endpoint region id secret
  export "RCLONE_CONFIG_$1_TYPE=s3" "RCLONE_CONFIG_$1_PROVIDER=Other" "RCLONE_CONFIG_$1_ENDPOINT=$2" \
    "RCLONE_CONFIG_$1_REGION=$3" "RCLONE_CONFIG_$1_ACCESS_KEY_ID=$4" \
    "RCLONE_CONFIG_$1_SECRET_ACCESS_KEY=$5" "RCLONE_CONFIG_$1_NO_CHECK_BUCKET=true"
}
remote FILES "$STORAGE_ENDPOINT" "$STORAGE_REGION" "$STORAGE_ACCESS_KEY_ID" "$STORAGE_SECRET_ACCESS_KEY"
remote VAULT "$BACKUP_ENDPOINT" "$BACKUP_REGION" "$BACKUP_ACCESS_KEY_ID" "$BACKUP_SECRET_ACCESS_KEY"

# Encrypts everything before it leaves the server. Without BACKUP_PASSWORD, a backup is worthless.
RCLONE_CONFIG_SAFE_PASSWORD=$(printf %s "$BACKUP_PASSWORD" | rclone obscure -)
export RCLONE_CONFIG_SAFE_PASSWORD RCLONE_CONFIG_SAFE_TYPE=crypt \
  RCLONE_CONFIG_SAFE_REMOTE="VAULT:$BACKUP_BUCKET" RCLONE_CONFIG_SAFE_FILENAME_ENCRYPTION=off \
  RCLONE_CONFIG_SAFE_DIRECTORY_NAME_ENCRYPTION=false RCLONE_CONFIG_SAFE_SUFFIX=none \
  RCLONE_CONFIG=/tmp/rclone.conf RCLONE_LOG_LEVEL=ERROR
touch "$RCLONE_CONFIG"

say() { printf '{"service":"backup","time":"%s","msg":"%s"}\n' "$(date -u +%FT%TZ)" "$*"; }
