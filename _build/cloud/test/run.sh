#!/bin/sh
# Loads the script into an empty throwaway Postgres (16+) and checks who can see and change what. Usage: test/run.sh
set -e
here=$(cd "$(dirname "$0")" && pwd); bin=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}; dir=$(mktemp -d)
if [ "$(id -u)" = 0 ]; then chown postgres "$dir"; as="runuser -u postgres --"; else as=""; fi
trap '$as "$bin/pg_ctl" -D "$dir/db" -m immediate stop >/dev/null 2>&1; rm -rf "$dir"' EXIT
$as "$bin/initdb" -D "$dir/db" -U postgres -A trust >/dev/null
$as "$bin/pg_ctl" -D "$dir/db" -o "-k $dir -c listen_addresses=" -l "$dir/log" -w start >/dev/null
q() { "$bin/psql" -h "$dir" -U postgres -q -v ON_ERROR_STOP=1 "$@"; }
q < "$here/supabase-stub.sql"
for f in "$here"/../[0-9]*.sql; do q < "$f"; done
out=$(q < "$here/access.sql"); echo "$out"
! echo "$out" | grep -q '^FAIL'
