#!/bin/sh
# Checks src/cloud.js (two phones, one account) against a throwaway Postgres and the real PostgREST. Usage: POSTGREST=/path/to/postgrest test/run-sync.sh [part of a check's name]
# TEST=photos.test.cjs checks src/photos.js the same way.
# TEST=app.test.cjs APP=/path/to/built/app checks sign-in and saving in the app itself, in a browser (NODE_PATH=$(npm root -g)).
# PostgREST: one file inside the Docker image postgrest/postgrest (v18.0-linux-amd64).
set -e
here=$(cd "$(dirname "$0")" && pwd); bin=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}; dir=$(mktemp -d); chmod 755 "$dir"; port=${PORT:-3911}
if [ "$(id -u)" = 0 ]; then mkdir "$dir/s"; chown postgres "$dir" "$dir/s"; as="runuser -u postgres --"; else mkdir "$dir/s"; as=""; fi
trap 'kill $pr 2>/dev/null; $as "$bin/pg_ctl" -D "$dir/db" -m immediate stop >/dev/null 2>&1; rm -rf "$dir"' EXIT
$as "$bin/initdb" -D "$dir/db" -U postgres -A trust -E UTF8 --locale=C >/dev/null
$as "$bin/pg_ctl" -D "$dir/db" -o "-k $dir/s -c listen_addresses= -c fsync=off" -l "$dir/log" -w start >/dev/null
for f in "$here/supabase-stub.sql" "$here"/../[0-9]*.sql; do "$bin/psql" -h "$dir/s" -U postgres -q -v ON_ERROR_STOP=1 -f "$f"; done
SECRET=only-for-this-throwaway-test-0123456789
PGRST_DB_URI="postgresql:///postgres?host=$dir/s&user=postgres" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=$SECRET PGRST_SERVER_PORT=$port PGRST_LOG_LEVEL=crit "$POSTGREST" >"$dir/rest.log" 2>&1 & pr=$!
i=0; until curl -s -o /dev/null "http://127.0.0.1:$port/"; do i=$((i+1)); [ $i -lt 50 ] || { cat "$dir/rest.log"; exit 1; }; sleep 0.2; done
CLOUD_JS=${CLOUD_JS:-$(ls "$here/../../src/cloud.js")} REST=http://127.0.0.1:$port SECRET=$SECRET PSQL=$bin/psql PGH=$dir/s node "$here/${TEST:-sync.test.cjs}" "$@"
