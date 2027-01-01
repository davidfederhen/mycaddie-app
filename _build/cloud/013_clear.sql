-- Keddie cloud, step 13: Reset clears the account too (David, 2 January 2027). Needs 012.
--   clear_my_data(ticket)   everything the player recorded goes, in one step or not at all. The account, name, username, friends, blocks and privacy choices stay.
--                           Returns { n, at, files, parts }: files = the pictures the app deletes next (the database can't), parts = what is left of the private parts
-- The private part "cleared" { n, at, by } counts the resets. A phone that remembers a smaller n still holds the old rounds: it empties itself before it saves anything (cloud.js). Rows are really deleted, so an old phone can't change them back to life.
-- What others have stays theirs: cards they saved, also of my rounds. Cards nobody saved go, and links to them stop working.
-- A round somebody has answered about keeps its row (day and course), so a "no" is remembered when the same round comes back from a file.

begin;

create function public.clear_my_data(ticket text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); files jsonb; handle text; called jsonb; privacy jsonb; c jsonb;
begin
  if me is null then raise exception 'sign_in_first'; end if;
  perform 1 from auth.users u where u.id = me for update;   -- two resets at once: one after the other
  select coalesce(jsonb_agg(o.name), '[]') into files from storage.objects o where o.bucket_id = 'photos' and o.name like me::text || '/%';
  select p.handle into handle from public.profiles p where p.id = me;
  select coalesce(jsonb_object_agg(k, p.data -> k), '{}') into called from public.private_parts p cross join unnest(array['name', 'firstName', 'lastName', 'handle']) k where p.user_id = me and p.part = 'profile' and p.data ? k;
  if handle is not null and coalesce(called ->> 'handle', '') = '' then called := called || jsonb_build_object('handle', handle); end if;
  select jsonb_object_agg(k, p.data -> k) into privacy from public.private_parts p cross join unnest(array['privacy', 'publicProfile']) k where p.user_id = me and p.part = 'settings' and p.data ? k;

  delete from inside.people p where p.keeper = me;
  delete from public.photos p where p.owner = me;
  delete from public.cards x where x.owner = me or (x.owner is null and x.keeper = me);
  delete from inside.asks a where a.scorer = me and a.state = 'open';
  update inside.asks a set data = null where a.scorer = me and a.data is not null;
  delete from inside.taken_back t using public.rounds r where r.id = t.round_id and r.started_by = me;
  delete from public.rounds r where r.started_by = me and not exists (select 1 from public.cards x where x.round_id = r.id) and not exists (select 1 from inside.asks a where a.round_id = r.id);
  delete from public.private_parts p where p.user_id = me and p.part <> 'cleared';

  if called <> '{}' then insert into public.private_parts (user_id, part, data) values (me, 'profile', called); end if;
  if privacy is not null then insert into public.private_parts (user_id, part, data) values (me, 'settings', privacy); end if;
  insert into public.private_parts as p (user_id, part, data) values (me, 'cleared', jsonb_build_object('n', 1, 'at', now(), 'by', left(ticket, 60)))
    on conflict (user_id, part) do update set data = jsonb_build_object('n', coalesce((p.data ->> 'n')::int, 0) + 1, 'at', now(), 'by', left(ticket, 60)) returning p.data into c;
  return jsonb_build_object('n', c -> 'n', 'at', c -> 'at', 'files', files, 'parts', (select jsonb_agg(jsonb_build_object('part', p.part, 'rev', p.rev, 'data', p.data)) from public.private_parts p where p.user_id = me));
end $$;
revoke all on function public.clear_my_data(text) from public, anon, authenticated;
grant execute on function public.clear_my_data(text) to authenticated;

commit;
