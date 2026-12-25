#!/bin/sh
set -eu

# Restore pg_dumpall globals on a fresh PostgreSQL cluster while handling the
# two hazards seen in the 2026-12-23 drills:
#   1. When the cluster was initialised with the migrator superuser, globals.sql
#      still contains `CREATE ROLE <migrator>;` and fails on the existing role.
#   2. `GRANT ... GRANTED BY <migrator>` fails when executed as a different
#      superuser; it must run under `SET ROLE <migrator>`.
#
# Usage (on the target host, stack database container running):
#   ./restore-globals.sh <globals.sql> [migrator_role] [container]
#
# The current superuser is read from the container's POSTGRES_USER.

GLOBALS=${1:?usage: restore-globals.sh <globals.sql> [migrator_role] [container]}
MIGRATOR=${2:-apps_migrator}
CONTAINER=${3:-platform-db}
[ -f "$GLOBALS" ] || { echo "restore-globals: missing $GLOBALS" >&2; exit 1; }

SUPERUSER=$(podman exec "$CONTAINER" printenv POSTGRES_USER)
[ -n "$SUPERUSER" ] || { echo "restore-globals: POSTGRES_USER is unset in $CONTAINER" >&2; exit 1; }

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

if [ "$SUPERUSER" = "$MIGRATOR" ]; then
  # Running as the migrator superuser: skip only its own role creation; the
  # ALTER/grantor statements are valid as the current role.
  awk -v role="$MIGRATOR" '
    $0 == "CREATE ROLE " role ";" { next }
    { print }
  ' "$GLOBALS" > "$WORK/globals.sql"
  podman exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$SUPERUSER" -d postgres < "$WORK/globals.sql"
  exit 0
fi

# Different superuser: run ordinary statements now (including creating the
# migrator role), defer GRANT ... GRANTED BY <migrator> lines to
# SET ROLE <migrator>.
awk -v role="$MIGRATOR" '
  $0 ~ ("^GRANT .* GRANTED BY " role ";$") { print > defer; next }
  { print }
' defer="$WORK/grants.sql" "$GLOBALS" > "$WORK/roles.sql"
podman exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$SUPERUSER" -d postgres < "$WORK/roles.sql"
if [ -s "$WORK/grants.sql" ]; then
  {
    printf 'SET ROLE %s;\n' "$MIGRATOR"
    cat "$WORK/grants.sql"
  } | podman exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U "$SUPERUSER" -d postgres
fi
