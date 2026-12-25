#!/usr/bin/env bash
# restore.sh list             what there is
# restore.sh check [name]     restores into a database of its own, looks at it, and removes it
# restore.sh database <name>  restores into DATABASE_URL, which must be empty
# restore.sh files            copies back what the storage bucket lacks. Changes nothing that is there
set -euo pipefail
# shellcheck source=remotes.sh
. /usr/local/bin/remotes.sh
ask() { psql --no-psqlrc --quiet --tuples-only --no-align --set ON_ERROR_STOP=1 "$@"; }
latest() { rclone lsf SAFE:database | sort | tail -n 1; }

restore_into() { # url name
  rclone copyto "SAFE:database/$2" /tmp/restore.dump
  pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$1" /tmp/restore.dump
  rm /tmp/restore.dump
  # A setting of the database itself, which a dump leaves out. See docs/database/README.md.
  ask -c 'ALTER DATABASE '"$(ask -c 'SELECT quote_ident(current_database())' "$1")"' SET jit = off' "$1"
  ask -c ANALYZE "$1" 2>/dev/null
}
contents() {
  ask -F ' ' -c "SELECT (SELECT count(*) FROM users) || ' people, ' || (SELECT count(*) FROM restaurants)
    || ' restaurants, ' || (SELECT count(*) FROM orders) || ' orders, the last from '
    || coalesce((SELECT max(created_at)::text FROM orders), 'never')
    || ', ' || (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL) || ' migrations'" "$1"
}

case ${1:-} in
  list) rclone lsl SAFE:database ;;
  check)
    name=${2:-$(latest)}
    [ -n "$name" ] || { echo 'There is no backup yet.' >&2; exit 1; }
    scratch=tastora_restore_check
    # The same address with another database name. Whatever follows a question mark stays.
    url=$(sed -E "s#(://[^/]+/)[^?]*#\1$scratch#" <<<"$DATABASE_URL")
    ask -c "DROP DATABASE IF EXISTS $scratch" -c "CREATE DATABASE $scratch" "$DATABASE_URL" 2>/dev/null
    trap 'ask -c "DROP DATABASE IF EXISTS $scratch" "$DATABASE_URL"' EXIT
    restore_into "$url" "$name"
    say "$name holds $(contents "$url")"
    ;;
  database)
    name=${2:?Name a backup. See: restore.sh list}
    tables=$(ask -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'" "$DATABASE_URL")
    [ "$tables" = 0 ] || { echo "DATABASE_URL already has $tables tables. Restore into an empty database." >&2; exit 1; }
    restore_into "$DATABASE_URL" "$name"
    say "Restored $name: $(contents "$DATABASE_URL")"
    ;;
  files)
    rclone copy SAFE:files "FILES:$STORAGE_BUCKET" --ignore-existing
    say "The storage bucket has $(rclone size "FILES:$STORAGE_BUCKET" | head -n 1)"
    ;;
  *) sed -n '2,5s/^# //p' "$0" >&2; exit 2 ;;
esac
