#!/usr/bin/env bash
# backup.sh once|always: saves the database and the files, encrypted, to the backup bucket.
set -euo pipefail
# shellcheck source=remotes.sh
. /usr/local/bin/remotes.sh
MEASURED=/metrics/backup.prom
every=$((BACKUP_EVERY_HOURS * 3600))

measure() { # last success, size
  cat > "$MEASURED.new" <<EOF
tastora_backup_last_success_timestamp_seconds $1
tastora_backup_interval_seconds $every
tastora_backup_size_bytes $2
EOF
  mv "$MEASURED.new" "$MEASURED"
}

back_up() {
  local dump name size oldest
  dump=$(mktemp /tmp/tastora.XXXXXX)
  # shellcheck disable=SC2064 # The name is known now, and gone at the end.
  trap "rm -f '$dump'" EXIT
  name="tastora-$(date -u +%Y%m%dT%H%M%SZ).dump"

  pg_dump --format=custom --no-owner --no-privileges --file="$dump" "$DATABASE_URL"
  grep -q 'TABLE DATA public orders' < <(pg_restore --list "$dump") ||
    { say "The dump has no orders table. Not saved."; exit 1; }
  rclone copyto "$dump" "SAFE:database/$name"
  # Read it back: what cannot be read is not a backup.
  rclone cat "SAFE:database/$name" | cmp --silent - "$dump" ||
    { say "$name came back different."; exit 1; }

  # An empty bucket is more likely a new or a wrong one than a marketplace without a single image.
  if [ -z "$(rclone lsf -R --files-only "FILES:$STORAGE_BUCKET" | head -n 1)" ] &&
    [ -n "$(rclone lsf -R --files-only SAFE:files 2>/dev/null | head -n 1)" ]; then
    say "The database is saved, but the storage bucket is empty and its backup is not. Run: restore.sh files"
    exit 1
  fi
  # What was deleted or replaced since last time moves to a folder of its own for a while.
  rclone sync "FILES:$STORAGE_BUCKET" SAFE:files --exclude 'pending/**' \
    --backup-dir "SAFE:files-removed/$(date -u +%Y%m%d)"

  rclone delete SAFE:database --min-age "${BACKUP_KEEP_DAYS}d"
  oldest=$(date -u -d "$BACKUP_KEEP_DAYS days ago" +%Y%m%d)
  for day in $(rclone lsf --dirs-only SAFE:files-removed 2>/dev/null | tr -d /); do
    [[ $day < $oldest ]] && rclone purge "SAFE:files-removed/$day"
  done

  size=$(stat --format=%s "$dump")
  measure "$(date +%s)" "$size"
  say "Saved $name, $size bytes, and the files"
}

case ${1:-} in
  once) back_up ;;
  always)
    trap 'exit 0' TERM INT
    while :; do
      last=$(awk '/last_success/ { print int($2) }' "$MEASURED" 2>/dev/null || echo 0)
      wait_for=$((${last:-0} + every - $(date +%s)))
      if ((wait_for <= 0)); then
        # A process of its own: inside `if`, Bash would carry on after an error.
        if bash "$0" once; then continue; fi
        say "Backup failed. Trying again in 15 minutes"
        wait_for=900
      fi
      sleep "$wait_for" & wait $!
    done
    ;;
  *) echo 'Use: backup.sh once|always' >&2; exit 2 ;;
esac
