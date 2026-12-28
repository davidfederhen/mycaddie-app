#!/bin/sh
# Prints the same checks as one statement for the real Supabase database. It ends in an error ON PURPOSE: the error text carries the result
# and makes the database take everything back, so the made-up players never stay.
here=$(cd "$(dirname "$0")" && pwd)
echo 'begin;'
sed '/^\\pset/,$d; /^\\/d' "$here/access.sql"
cat <<'S'
do $$ begin raise exception 'RESULT % of %; failed: %', (select count(*) filter (where ok) from public.results), (select count(*) from public.results), (select coalesce(string_agg(what, ' | '), 'none') from public.results where not ok); end $$;
S
