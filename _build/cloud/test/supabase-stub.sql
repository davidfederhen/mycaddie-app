-- The few parts of Supabase the script needs, for a plain Postgres.
create role anon nologin; create role authenticated nologin;
create schema auth; grant usage on schema auth, public to anon, authenticated;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
-- Supabase hands every new table to these roles unless a script takes it back; same here, so the test notices a forgotten revoke
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
