-- Keddie cloud, step 6: real players. Until now nobody had a row in "profiles", so nobody could be found.
--   set_me()         gives the signed-in player a username, that makes them findable. Usernames are lower case and unique.
--   find_players()   by name or username, at least three letters, 20 results at most. By email only with the whole, confirmed address, and only if that player allows it.
--   friends_rounds() the newest signed rounds of the players I follow, each one exactly as see_card() hands it out.
--   my_follows()     now also tells since when, for the news and "Follow back". Never for a request of mine that is still open: a no stays untold.
--   Profile pictures can be read by signed-in players ("person" is for everyone in the privacy list). Photos of rounds stay closed.

begin;

-- ---- username ----
-- { ok: true, handle } or { ok: false, why: 'form' | 'taken' }. A reserved name counts as taken
create function public.set_me(handle text, name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); h text := lower(ltrim(trim(coalesce(set_me.handle, '')), '@')); n text := left(regexp_replace(trim(coalesce(set_me.name, '')), '\s+', ' ', 'g'), 80); broken text;
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if h !~ '^[a-z0-9][a-z0-9_.]{1,28}[a-z0-9]$' then return '{"ok":false,"why":"form"}'; end if;
  begin
    insert into public.profiles as p (id, handle, name) values (me, h, n)
      on conflict (id) do update set handle = excluded.handle, name = excluded.name where (p.handle, p.name) is distinct from (excluded.handle, excluded.name);
  exception when unique_violation then return '{"ok":false,"why":"taken"}';
    when check_violation then get stacked diagnostics broken = constraint_name; if broken = 'profiles_handle_reserved' then return '{"ok":false,"why":"taken"}'; end if; raise;
  end;
  return jsonb_build_object('ok', true, 'handle', h);
end $$;
-- while typing: 'free', 'mine', 'taken' or 'form'
create function public.check_handle(handle text) returns text language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then null
    when h !~ '^[a-z0-9][a-z0-9_.]{1,28}[a-z0-9]$' then 'form'
    when exists (select 1 from public.profiles p where p.handle = h and p.id = auth.uid()) then 'mine'
    when h in ('admin', 'keddie', 'support', 'help', 'official', 'root') or exists (select 1 from public.profiles p where p.handle = h) then 'taken'
    else 'free' end from (select lower(ltrim(trim(coalesce(check_handle.handle, '')), '@')) as h) x
$$;

-- ---- a player in a list ----
create function inside.face(u uuid) returns text language sql stable set search_path = '' as $$
  select f.file from public.photos f where f.owner = u and f.name = 'profile' and f.card_id is null and f.deleted_at is null
$$;
create or replace function inside.person(u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'handle', p.handle, 'name', p.name) || jsonb_strip_nulls(jsonb_build_object('photo', inside.face(p.id))) from public.profiles p where p.id = u
$$;
-- with home club and handicap, if the viewer may see them
create function inside.person_for(viewer uuid, u uuid) returns jsonb language sql stable set search_path = '' as $$
  select inside.person(u) || jsonb_strip_nulls(jsonb_build_object(
    'home', case when inside.wide(inside.choice(u, 'home')) >= n then (select p.data from public.private_parts p where p.user_id = u and p.part = 'homeCourse') end,
    'hcp', case when inside.wide(inside.choice(u, 'hcp')) >= n then (select p.data -> 'hcp' from public.private_parts p where p.user_id = u and p.part = 'profile') end))
  from (select inside.near(viewer, u) as n) x
$$;

-- ---- search ----
-- "Find me by email" (K_PRIV): everybody or nobody
insert into inside.privacy values
  ('email',    'everyone', '{everyone,me}');
-- email addresses looked up in this hour: nobody can try out long lists
create table inside.lookups (user_id uuid primary key references auth.users (id) on delete cascade, hour timestamptz not null, n integer not null);
revoke all on inside.lookups from public, anon, authenticated;
-- the start of the username, of the name or of any word in the name. "@..." looks at usernames only, a whole email address at nothing else. The answer never holds an address
create function public.find_players(words text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); tries integer; q text := lower(regexp_replace(trim(coalesce(words, '')), '\s+', ' ', 'g')); at boolean := left(q, 1) = '@'; out jsonb;
begin
  if me is null then return null; end if;
  if q ~ '^[^@ ]+@[^@ ]+\.[^@ .]{2,}$' then
    insert into inside.lookups as l values (me, date_trunc('hour', now()), 1) on conflict (user_id) do update set n = case when l.hour = excluded.hour then l.n + 1 else 1 end, hour = excluded.hour returning n into tries;
    if tries > 60 then raise exception 'too_many_searches'; end if;
    select coalesce(jsonb_agg(inside.person_for(me, p.id) || jsonb_build_object('follow', inside.follow_state(me, p.id))), '[]') into out
      from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = q and u.email_confirmed_at is not null and u.id <> me and inside.choice(u.id, 'email') = 'everyone';
    return out;
  end if;
  q := ltrim(q, '@'); if length(q) < 3 or length(q) > 80 then return '[]'; end if;
  select coalesce(jsonb_agg(inside.person_for(me, x.id) || jsonb_build_object('follow', inside.follow_state(me, x.id)) order by x.exact desc, x.shown, x.handle), '[]') into out from (
    select p.id, p.handle, p.handle = q as exact, lower(p.name) as shown from public.profiles p
    where p.id <> me and (starts_with(p.handle, q) or (not at and strpos(' ' || lower(p.name), ' ' || q) > 0)) order by 3 desc, 4, 2 limit 20) x;
  return out;
end $$;

-- ---- following ----
alter table public.follows add column answered_at timestamptz;
create or replace function public.follow(player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if not exists (select 1 from public.profiles p where p.id = me) then raise exception 'profile_first'; end if;   -- the player must see who asks
  if me = follow.player or not exists (select 1 from public.profiles p where p.id = follow.player) then raise exception 'no_such_player'; end if;
  if (select count(*) from public.follows f where f.follower = me and f.state <> 'confirmed') >= 100 then raise exception 'too_many_requests'; end if;
  insert into public.follows (follower, player) values (me, follow.player) on conflict on constraint follows_pkey do nothing;
end $$;
create or replace function public.answer_follow(follower uuid, yes boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.follows f set state = case when yes then 'confirmed' else 'declined' end, answered_at = now()
    where f.follower = answer_follow.follower and f.player = auth.uid() and f.state <> case when yes then 'confirmed' else 'declined' end;
end $$;
create or replace function public.my_follows() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'requests',  coalesce(jsonb_agg(inside.person_for(m.id, f.follower) || jsonb_build_object('at', f.created_at) order by f.created_at desc) filter (where f.player = m.id and f.state = 'asked'), '[]'),
    'followers', coalesce(jsonb_agg(inside.person_for(m.id, f.follower) || jsonb_build_object('at', f.answered_at) order by a.handle) filter (where f.player = m.id and f.state = 'confirmed'), '[]'),
    'following', coalesce(jsonb_agg(inside.person_for(m.id, f.player) || jsonb_build_object('at', f.answered_at) order by b.handle) filter (where f.follower = m.id and f.state = 'confirmed'), '[]'),
    'asked',     coalesce(jsonb_agg(inside.person_for(m.id, f.player) order by b.handle) filter (where f.follower = m.id and f.state <> 'confirmed'), '[]'))
  from (select auth.uid() as id) m left join public.follows f on m.id in (f.follower, f.player) left join public.profiles a on a.id = f.follower left join public.profiles b on b.id = f.player
$$;

-- ---- the feed ----
create function public.friends_rounds(skip integer default 0) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.see_card(x.id) order by x.played_on desc, x.id), '[]') from (
    select c.id, r.played_on from public.follows f join public.cards c on c.owner = f.player join public.rounds r on r.id = c.round_id
    where f.follower = auth.uid() and f.state = 'confirmed' and c.signed_at is not null and c.deleted_at is null and inside.sees_round(auth.uid(), c)
      and exists (select 1 from public.profiles p where p.id = c.owner)
    order by r.played_on desc, c.id limit 30 offset greatest(0, least(coalesce(skip, 0), 1000))) x
$$;

-- ---- profile pictures ----
create function public.k_is_face(path text) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.photos f join public.profiles p on p.id = f.owner where f.file = path and f.name = 'profile' and f.card_id is null and f.deleted_at is null)
$$;
create policy "photos: profile pictures, read" on storage.objects for select to authenticated using (bucket_id = 'photos' and (select public.k_is_face(name)));

-- see_card() as in 005, plus "from" = the hole the round started on
create or replace function public.see_card(card uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.cards; r public.rounds; near integer; out jsonb; guests integer; known jsonb;
begin
  if me is null then return null; end if;
  select x.* into c from public.cards x where x.id = card; if not found then return null; end if;
  if inside.sees_round(me, c) is not true then return null; end if;
  near := inside.near(me, c.owner, c.round_id);
  if near > 1 and not exists (select 1 from public.profiles p where p.id = c.owner) then return null; end if;
  select x.* into r from public.rounds x where x.id = c.round_id;
  out := jsonb_build_object('id', c.id, 'player', inside.person(c.owner), 'day', r.played_on, 'signed', c.signed_at is not null,
    'course', (select coalesce(jsonb_object_agg(k, r.course -> k), '{}') from unnest(array['course', 'courseId', 'club', 'layout']) k where r.course ? k),
    'tee', case when jsonb_typeof(c.data -> 'tee') = 'object' then (c.data -> 'tee') - 'gender' end,
    'holes', case when jsonb_typeof(c.data -> 'holes') = 'array' then (select coalesce(jsonb_agg(case when jsonb_typeof(h) = 'object' then
        (select coalesce(jsonb_object_agg(k, h -> k), '{}') from unnest(array['score', 'pickup', 'putts', 'fw']) k where h ? k) end order by n), '[]')
      from jsonb_array_elements(c.data -> 'holes') with ordinality q (h, n)) end)
    || (select coalesce(jsonb_object_agg(k, c.data -> k), '{}') from unnest(array['name', 'start', 'from', 'par', 'pars', 'total', 'kind', 'scoring', 'complete']) k where c.data ? k);
  if inside.wide(inside.choice(c.owner, 'hcp')) >= near and c.data ? 'hcp' then out := out || jsonb_build_object('hcp', c.data -> 'hcp'); end if;
  if near <= 1 then out := out || jsonb_build_object('teeTime', r.tee_time); end if;
  -- the route: others only once the round is signed, and never against the player's "only me"
  if near = 0 or (c.signed_at is not null and inside.choice(c.owner, 'route') <> 'me') then out := out || jsonb_strip_nulls(jsonb_build_object('route', inside.route(c.data -> 'route'))); end if;
  -- partners by name only if the viewer may see that partner's own round, otherwise "Guest" (name null)
  select greatest(0, case when jsonb_typeof(p.data -> 'round' -> 'partners') = 'array' then jsonb_array_length(p.data -> 'round' -> 'partners') else 0 end) into guests from public.card_private p where p.card_id = c.id;
  select jsonb_agg(case when inside.sees_round(me, o) then inside.person(o.owner) end order by inside.sees_round(me, o) desc nulls last, o.id) into known from public.cards o where o.round_id = c.round_id and o.id <> c.id and o.deleted_at is null;
  known := coalesce(known, '[]'); guests := least(coalesce(guests, 0), 8);
  while jsonb_array_length(known) < guests loop known := known || 'null'::jsonb; end loop;
  out := out || jsonb_build_object('partners', known);
  return out;
end $$;

revoke all on all functions in schema inside from public, anon, authenticated;
revoke all on function public.set_me(text, text), public.check_handle(text), public.find_players(text), public.friends_rounds(integer), public.k_is_face(text) from public, anon, authenticated;
grant execute on function public.set_me(text, text), public.check_handle(text), public.find_players(text), public.friends_rounds(integer), public.k_is_face(text) to authenticated;

commit;
