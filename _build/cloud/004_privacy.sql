-- Keddie cloud, step 4: who sees what, and following. The same rules as the block KEDDIE PRIVACY v1 in the app (Settings, PublicProfile, RoundRecord),
-- enforced here, so that no changed app can get around them.
--
--   Nobody reads another player's tables. Others only get what see_card() and see_player() hand out, and those name every single thing they give away.
--   So something new stays private until somebody adds it there. Never handed out: notes, shots, bag, the round's own name (free text), gender, time of day.
--   A player without a row in "profiles" can't be found, seen or followed.
--
-- Following is a request until the other player confirms (David, 2026-12-28). A no is never told: the asker sees "asked", for good.

begin;

create schema inside;                          -- helpers and tables the web interface can't reach
revoke all on schema inside from public;

-- ---- the list ----
-- One line per element, equal to K_PRIV: who sees it at the start, what the player may choose (empty = keddie decides). 'round' = the same people as that round.
-- Never make a start value wider for existing players. test/privacy-list.cjs compares this with the app.
create table inside.privacy (id text primary key, at_start text not null, may text[] not null);
insert into inside.privacy values
  ('person',   'everyone', '{}'),
  ('home',     'everyone', '{everyone,me}'),
  ('hcp',      'everyone', '{everyone,me}'),
  ('scores',   'everyone', '{everyone,me}'),
  ('trophies', 'everyone', '{everyone,me}'),
  ('rounds',   'club',     '{everyone,club,followers,me}'),
  ('card',     'round',    '{}'),
  ('stats',    'round',    '{}'),
  ('dayHcp',   'round',    '{}'),
  ('photos',   'round',    '{round,me}'),
  ('partners', 'round',    '{}'),
  ('places',   'round',    '{round,me}'),
  ('unsigned', 'partners', '{}'),
  ('teeTime',  'partners', '{}'),
  ('notes',    'me',       '{}'),
  ('shots',    'me',       '{}'),
  ('bag',      'me',       '{}');

-- ---- following ----
-- wanted = the asker still wants it. A declined request keeps its row even when it is taken back, so asking again doesn't ask the player again.
create table public.follows (
  follower   uuid not null references auth.users (id) on delete cascade,
  player     uuid not null references auth.users (id) on delete cascade,
  state      text not null default 'asked' check (state in ('asked', 'confirmed', 'declined')),
  wanted     boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (follower, player),
  check (follower <> player)
);
create index follows_by_player on public.follows (player);
alter table public.follows enable row level security;          -- no rules on purpose: the asker must not read "declined"
revoke all on public.follows from public, anon, authenticated;

-- ---- who is asking ----
-- narrow to wide: 0 me, 1 partners, 2 followers, 3 club, 4 everyone (signed in)
create function inside.wide(who text) returns integer language sql immutable set search_path = '' as $$
  select coalesce(array_position(array['me', 'partners', 'followers', 'club', 'everyone'], who) - 1, 0)
$$;
-- Same home club = everyone who picked it (David, 2026-12-28; may change, then only here). A course id is "<club>/<course>"
create function inside.club(u uuid) returns text language sql stable set search_path = '' as $$
  select nullif(split_part(p.data #>> '{}', '/', 1), '') from public.private_parts p where p.user_id = u and p.part = 'homeCourse' and jsonb_typeof(p.data) = 'string'
$$;
-- how close the viewer is to the player; with a round: also as playing partner
create function inside.near(viewer uuid, player uuid, round uuid default null) returns integer language sql stable set search_path = '' as $$
  select case
    when viewer is null then 9
    when viewer = player then 0
    when round is not null and exists (select 1 from public.cards c where c.round_id = round and c.owner = viewer and c.deleted_at is null) then 1
    when exists (select 1 from public.follows f where f.follower = viewer and f.player = near.player and f.state = 'confirmed') then 2
    when inside.club(viewer) = inside.club(player) then 3
    else 4 end
$$;

-- ---- what the player decided ----
create function inside.choice(player uuid, element text) returns text language sql stable set search_path = '' as $$
  select coalesce((select case when own = any (l.may) then own else l.at_start end from inside.privacy l
    left join lateral (select coalesce(nullif(s.data -> 'privacy' ->> element, ''), case when s.data -> 'publicProfile' ->> element = 'false' then 'me' end) as own
      from public.private_parts s where s.user_id = player and s.part = 'settings') x on true
    where l.id = element), 'me')
$$;
-- the round's own choice (seenBy; older apps keep it in the private part), else the setting. The old "Private round" always wins
create function inside.round_for(c public.cards) returns text language sql stable set search_path = '' as $$
  select case when c.visibility = 'only_me' then 'me' when own in ('me', 'partners', 'followers', 'club', 'everyone') then own else inside.choice(c.owner, 'rounds') end
  from (select coalesce(c.data ->> 'seenBy', (select p.data -> 'round' ->> 'seenBy' from public.card_private p where p.card_id = c.id)) as own) x
$$;
-- playing partners always see the round they played in, everybody else only once it is signed
create function inside.sees_round(viewer uuid, c public.cards) returns boolean language sql stable set search_path = '' as $$
  select c.owner is not null and c.deleted_at is null and (n <= 1 or (c.signed_at is not null and inside.wide(inside.round_for(c)) >= n))
  from (select inside.near(viewer, c.owner, c.round_id) as n) x
$$;
-- player's name, or what stands in for it
create function inside.person(u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'handle', p.handle, 'name', p.name) from public.profiles p where p.id = u
$$;
create function inside.follow_state(viewer uuid, target uuid) returns text language sql stable set search_path = '' as $$
  select coalesce((select case when f.state = 'confirmed' then 'following' when f.wanted then 'asked' end from public.follows f where f.follower = viewer and f.player = target), 'none')
$$;

-- ---- a scorecard ----
create function public.see_card(card uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
    || (select coalesce(jsonb_object_agg(k, c.data -> k), '{}') from unnest(array['start', 'par', 'pars', 'total', 'kind', 'scoring', 'complete']) k where c.data ? k);
  if inside.wide(inside.choice(c.owner, 'hcp')) >= near and c.data ? 'hcp' then out := out || jsonb_build_object('hcp', c.data -> 'hcp'); end if;
  if near <= 1 then out := out || jsonb_build_object('teeTime', r.tee_time); end if;
  -- partners by name only if the viewer may see that partner's own round, otherwise "Guest" (name null)
  select greatest(0, case when jsonb_typeof(p.data -> 'round' -> 'partners') = 'array' then jsonb_array_length(p.data -> 'round' -> 'partners') else 0 end) into guests from public.card_private p where p.card_id = c.id;
  select jsonb_agg(case when inside.sees_round(me, o) then inside.person(o.owner) end order by inside.sees_round(me, o) desc nulls last, o.id) into known from public.cards o where o.round_id = c.round_id and o.id <> c.id and o.deleted_at is null;
  known := coalesce(known, '[]'); guests := least(coalesce(guests, 0), 8);
  while jsonb_array_length(known) < guests loop known := known || 'null'::jsonb; end loop;
  out := out || jsonb_build_object('partners', known);
  return out;
end $$;

-- ---- a player's page ----
create function public.see_player(player uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); near integer; out jsonb; who integer;
begin
  if me is null then return null; end if;
  out := inside.person(player); if out is null then return null; end if;
  near := inside.near(me, player); who := inside.wide(inside.choice(player, 'rounds'));
  out := out || jsonb_build_object('follow', inside.follow_state(me, player), 'followsMe', exists (select 1 from public.follows f where f.follower = see_player.player and f.player = me and f.state = 'confirmed'),
    'locked', near > who and who > 0);   -- true = following would show the rounds
  if inside.wide(inside.choice(player, 'home')) >= near then out := out || jsonb_build_object('home', (select p.data from public.private_parts p where p.user_id = see_player.player and p.part = 'homeCourse')); end if;
  if inside.wide(inside.choice(player, 'hcp')) >= near then out := out || jsonb_build_object('hcp', (select p.data -> 'hcp' from public.private_parts p where p.user_id = see_player.player and p.part = 'profile')); end if;
  -- rounds only the player sees count for nothing, also not in the numbers
  if inside.wide(inside.choice(player, 'scores')) >= near then
    out := out || (select jsonb_build_object('count', count(*) filter (where n > 0), 'best', min(total) filter (where holes >= 18 and n >= 18)) from (
      select case when jsonb_typeof(c.data -> 'holes') = 'array' then jsonb_array_length(c.data -> 'holes') else 0 end as holes, s.n, s.total
      from public.cards c cross join lateral (select count(*) as n, sum((h ->> 'score')::integer) as total
        from jsonb_array_elements(case when jsonb_typeof(c.data -> 'holes') = 'array' then c.data -> 'holes' else '[]' end) h where h ->> 'score' ~ '^[0-9]{1,3}$') s
      where c.owner = see_player.player and c.deleted_at is null and c.signed_at is not null and inside.round_for(c) <> 'me') q);
  end if;
  out := out || jsonb_build_object('rounds', coalesce((select jsonb_agg(q.x order by q.d desc) from (
    select r.played_on as d, jsonb_build_object('id', c.id, 'day', r.played_on, 'total', c.data -> 'total', 'par', c.data -> 'par', 'holes', case when jsonb_typeof(c.data -> 'holes') = 'array' then jsonb_array_length(c.data -> 'holes') end,
      'course', r.course -> 'course', 'courseId', r.course -> 'courseId', 'club', r.course -> 'club', 'layout', r.course -> 'layout') as x
    from public.cards c join public.rounds r on r.id = c.round_id where c.owner = see_player.player and c.signed_at is not null and inside.sees_round(me, c) order by r.played_on desc limit 50) q), '[]'));
  if near = 0 or inside.choice(player, 'places') <> 'me' then
    out := out || jsonb_build_object('most', (select jsonb_build_object('club', q.club, 'rounds', q.n) from (
      select r.course ->> 'club' as club, count(*) as n from public.cards c join public.rounds r on r.id = c.round_id
      where c.owner = see_player.player and c.signed_at is not null and inside.sees_round(me, c) and r.course ->> 'club' <> '' group by 1 order by 2 desc, 1 limit 1) q));
  end if;
  return out;
end $$;
create function public.find_player(handle text) returns jsonb language sql stable security definer set search_path = '' as $$
  select public.see_player(p.id) from public.profiles p where p.handle = lower(ltrim(trim(find_player.handle), '@'))
$$;

-- ---- following: ask, take back, answer ----
create function public.follow(player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if not exists (select 1 from public.profiles p where p.id = me) then raise exception 'profile_first'; end if;   -- the player must see who asks
  if me = follow.player or not exists (select 1 from public.profiles p where p.id = follow.player) then raise exception 'no_such_player'; end if;
  insert into public.follows as f (follower, player) values (me, follow.player) on conflict on constraint follows_pkey do update set wanted = true;
end $$;
create function public.unfollow(player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  update public.follows f set wanted = false where f.follower = me and f.player = unfollow.player and f.state = 'declined';
  delete from public.follows f where f.follower = me and f.player = unfollow.player and f.state <> 'declined';
end $$;
-- yes = confirm; no = decline, or stop somebody who follows already
create function public.answer_follow(follower uuid, yes boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.follows f set state = case when yes then 'confirmed' else 'declined' end where f.follower = answer_follow.follower and f.player = auth.uid() and f.wanted;
end $$;
-- requests = waiting for my answer. asked = I'm waiting, or was declined: the same on purpose. Sorted by name, so the order tells nothing either
create function public.my_follows() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'requests',  coalesce(jsonb_agg(inside.person(f.follower) order by f.created_at desc) filter (where f.player = m.id and f.state = 'asked'), '[]'),
    'followers', coalesce(jsonb_agg(inside.person(f.follower) order by a.handle) filter (where f.player = m.id and f.state = 'confirmed'), '[]'),
    'following', coalesce(jsonb_agg(inside.person(f.player) order by b.handle) filter (where f.follower = m.id and f.state = 'confirmed'), '[]'),
    'asked',     coalesce(jsonb_agg(inside.person(f.player) order by b.handle) filter (where f.follower = m.id and f.state <> 'confirmed' and f.wanted), '[]'))
  from (select auth.uid() as id) m left join public.follows f on m.id in (f.follower, f.player) left join public.profiles a on a.id = f.follower left join public.profiles b on b.id = f.player
$$;

-- ---- the tables themselves ----
-- Until now playing partners could read the whole row of a card in their round, with the handicap of the day even if hidden. Now they use see_card() too.
alter policy see on public.cards using (owner = (select auth.uid()) or (owner is null and keeper = (select auth.uid())));

revoke all on all tables in schema inside from public, anon, authenticated;
revoke all on all functions in schema inside from public, anon, authenticated;
revoke all on function public.see_card(uuid), public.see_player(uuid), public.find_player(text), public.follow(uuid), public.unfollow(uuid), public.answer_follow(uuid, boolean), public.my_follows() from public, anon, authenticated;
grant execute on function public.see_card(uuid), public.see_player(uuid), public.find_player(text), public.follow(uuid), public.unfollow(uuid), public.answer_follow(uuid, boolean), public.my_follows() to authenticated;

commit;
