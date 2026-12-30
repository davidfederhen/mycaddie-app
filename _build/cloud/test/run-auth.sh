#!/bin/sh
# Signs in by email code against the real sign-in server Supabase runs (GoTrue), a throwaway Postgres and a pretend mail server. Usage: GOTRUE=/path/to/x/usr/local test/run-auth.sh
# GoTrue: files inside the Docker image supabase/gotrue (v2.201.0 has the same database steps as the live project on 2026-12-29: compare "select max(version) from auth.schema_migrations").
# TEST=email-app.test.cjs APP=/path/to/built/app checks the screens in a browser (NODE_PATH=$(npm root -g)).
set -e
here=$(cd "$(dirname "$0")" && pwd); bin=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}; dir=$(mktemp -d); chmod 755 "$dir"; mkdir "$dir/s"; port=${PORT:-3941}
if [ "$(id -u)" = 0 ]; then chown postgres "$dir" "$dir/s"; as="runuser -u postgres --"; else as=""; fi
trap 'kill $pr 2>/dev/null; $as "$bin/pg_ctl" -D "$dir/db" -m immediate stop >/dev/null 2>&1; [ -n "$KEEP" ] || rm -rf "$dir"' EXIT
$as "$bin/initdb" -D "$dir/db" -U postgres -A trust >/dev/null
$as "$bin/pg_ctl" -D "$dir/db" -o "-k $dir/s -c listen_addresses=127.0.0.1 -p $((port+3)) -c fsync=off" -l "$dir/log" -w start >/dev/null
"$bin/psql" -h "$dir/s" -p $((port+3)) -U postgres -q -v ON_ERROR_STOP=1 <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_admin superuser; create role dashboard_user nologin;
create role supabase_auth_admin login superuser; create schema auth authorization supabase_auth_admin; alter role supabase_auth_admin set search_path = auth; create extension if not exists pgcrypto with schema public;
SQL
export GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin@127.0.0.1:$((port+3))/postgres?sslmode=disable" GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin@127.0.0.1:$((port+3))/postgres?sslmode=disable" GOTRUE_DB_MIGRATIONS_PATH="$GOTRUE/etc/auth/migrations" DB_NAMESPACE=auth
export API_EXTERNAL_URL=http://127.0.0.1:$port GOTRUE_API_HOST=127.0.0.1 PORT=$port GOTRUE_API_PORT=$port GOTRUE_SITE_URL=http://127.0.0.1:$port/site GOTRUE_LOG_LEVEL=${LOG:-warn}
export GOTRUE_JWT_SECRET=only-for-this-throwaway-test-0123456789 GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_DISABLE_SIGNUP=false
export GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=false GOTRUE_MAILER_OTP_LENGTH=6 GOTRUE_MAILER_OTP_EXP=${OTP_EXP:-3600} GOTRUE_SMTP_MAX_FREQUENCY=${GAP:-1s} GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 GOTRUE_RATE_LIMIT_VERIFY=1000 GOTRUE_RATE_LIMIT_OTP=1000
export GOTRUE_SMTP_HOST=127.0.0.1 GOTRUE_SMTP_PORT=$((port+1)) GOTRUE_SMTP_ADMIN_EMAIL=signin@mail.example.com GOTRUE_SMTP_SENDER_NAME=keddie
export GOTRUE_MAILER_TEMPLATES_MAGIC_LINK=http://127.0.0.1:$((port+2))/code.html GOTRUE_MAILER_TEMPLATES_CONFIRMATION=http://127.0.0.1:$((port+2))/code.html GOTRUE_MAILER_SUBJECTS_MAGIC_LINK="Your keddie code: {{ .Token }}" GOTRUE_MAILER_SUBJECTS_CONFIRMATION="Your keddie code: {{ .Token }}"
# stands in for Google: an ordinary "sign in at another site" with a verified address, which goes through the same linking code
export GOTRUE_EXTERNAL_KEYCLOAK_ENABLED=true GOTRUE_EXTERNAL_KEYCLOAK_CLIENT_ID=x GOTRUE_EXTERNAL_KEYCLOAK_SECRET=x GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI=http://127.0.0.1:$port/callback GOTRUE_EXTERNAL_KEYCLOAK_URL=http://127.0.0.1:$((port+2))
"$GOTRUE/bin/auth" migrate >"$dir/auth.log" 2>&1 || { tail -5 "$dir/auth.log"; exit 1; }
"$GOTRUE/bin/auth" serve >>"$dir/auth.log" 2>&1 & pr=$!
i=0; until curl -s --noproxy 127.0.0.1 -o /dev/null "http://127.0.0.1:$port/health"; do i=$((i+1)); [ $i -lt 50 ] || { tail "$dir/auth.log"; exit 1; }; sleep 0.2; done
AUTH=http://127.0.0.1:$port MAIL=$((port+1)) SITE=$((port+2)) PSQL=$bin/psql PGH=$dir/s PGP=$((port+3)) MAILS="$here/../mail" node "$here/${TEST:-email.test.cjs}" "$@" || { x=$?; [ -z "$LOG" ] || tail -20 "$dir/auth.log"; exit $x; }
