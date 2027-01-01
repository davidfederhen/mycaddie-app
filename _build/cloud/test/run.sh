#!/bin/sh
# Loads the script into an empty throwaway Postgres (16+) and checks who can see and change what. Usage: test/run.sh
set -e
here=$(cd "$(dirname "$0")" && pwd); bin=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}; dir=$(mktemp -d)
if [ "$(id -u)" = 0 ]; then chown postgres "$dir"; as="runuser -u postgres --"; else as=""; fi
trap '$as "$bin/pg_ctl" -D "$dir/db" -m immediate stop >/dev/null 2>&1; rm -rf "$dir"' EXIT
$as "$bin/initdb" -D "$dir/db" -U postgres -A trust -E UTF8 --locale=C >/dev/null
$as "$bin/pg_ctl" -D "$dir/db" -o "-k $dir -c listen_addresses=" -l "$dir/log" -w start >/dev/null
q() { "$bin/psql" -h "$dir" -U postgres -q -v ON_ERROR_STOP=1 "$@"; }
q < "$here/supabase-stub.sql"
for f in "$here"/../[0-9]*.sql; do q < "$f"; done
# every file of checks gets its own copy of the empty database
for t in ${CHECKS:-access privacy friends claiming partners reactions usernames people clear}; do "$bin/psql" -h "$dir" -U postgres -d template1 -q -c "create database $t template postgres"; q -d $t < "$here/$t.sql" > "$dir/$t.out" & done; wait
out=$(for t in ${CHECKS:-access privacy friends claiming partners reactions usernames people clear}; do echo "== $t"; cat "$dir/$t.out"; grep -q 'passed$' "$dir/$t.out" || echo "FAIL  $t stopped halfway"; done); echo "$out"
! echo "$out" | grep -q '^FAIL'
